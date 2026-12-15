import { CrossPostLog } from "./models/cross-post-log.model.ts";
import {
	type ProSocialPlatform,
	UserSocialAccount,
} from "./models/user-social-account.model.ts";

export interface UserSocialAccountRecord {
	autoCrossPost: boolean;
	connectionMode: "treg" | "direct";
	encryptedSecret: string | null;
	handle: string;
	id: string;
	includePostLink: boolean;
	instanceUrl: string | null;
	lastError: string | null;
	lastPostedAt: Date | null;
	platform: ProSocialPlatform;
	resourceRef: string | null;
	updatedAt: Date;
	userId: string;
}

export interface CrossPostLogRecord {
	createdAt: Date;
	error: string | null;
	externalId: string | null;
	externalUrl: string | null;
	id: string;
	platform: ProSocialPlatform;
	postId: string;
	status: "sent" | "failed";
	userId: string;
}

export interface UserSocialsStore {
	listByUser(userId: string): Promise<UserSocialAccountRecord[]>;
	listLogs(userId: string, limit?: number): Promise<CrossPostLogRecord[]>;
	recordLog(input: {
		error: string | null;
		externalId: string | null;
		externalUrl: string | null;
		platform: ProSocialPlatform;
		postId: string;
		status: "sent" | "failed";
		userId: string;
	}): Promise<CrossPostLogRecord>;
	remove(userId: string, platform: ProSocialPlatform): Promise<boolean>;
	updateDeliveryState(
		userId: string,
		platform: ProSocialPlatform,
		state: { lastError: string | null; lastPostedAt?: Date | null }
	): Promise<void>;
	upsert(input: {
		autoCrossPost: boolean;
		connectionMode: "treg" | "direct";
		encryptedSecret: string | null;
		handle: string;
		includePostLink: boolean;
		instanceUrl: string | null;
		platform: ProSocialPlatform;
		resourceRef: string | null;
		userId: string;
	}): Promise<UserSocialAccountRecord>;
}

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

interface RawAccount {
	_id: unknown;
	autoCrossPost?: boolean;
	connectionMode: "treg" | "direct";
	encryptedSecret?: string | null;
	handle: string;
	includePostLink?: boolean;
	instanceUrl?: string | null;
	lastError?: string | null;
	lastPostedAt?: Date | null;
	platform: ProSocialPlatform;
	resourceRef?: string | null;
	updatedAt?: Date;
	userId: string;
}

function toAccount(raw: RawAccount): UserSocialAccountRecord {
	return {
		id: String(raw._id),
		userId: String(raw.userId),
		platform: raw.platform,
		connectionMode: raw.connectionMode,
		handle: raw.handle,
		instanceUrl: raw.instanceUrl ?? null,
		resourceRef: raw.resourceRef ?? null,
		encryptedSecret: raw.encryptedSecret ?? null,
		autoCrossPost: raw.autoCrossPost !== false,
		includePostLink: raw.includePostLink !== false,
		lastPostedAt: raw.lastPostedAt ? new Date(raw.lastPostedAt) : null,
		lastError: raw.lastError ?? null,
		updatedAt: raw.updatedAt ? new Date(raw.updatedAt) : new Date(),
	};
}

interface RawLog {
	_id: unknown;
	createdAt?: Date;
	error?: string | null;
	externalId?: string | null;
	externalUrl?: string | null;
	platform: ProSocialPlatform;
	postId: string;
	status: "sent" | "failed";
	userId: string;
}

function toLog(raw: RawLog): CrossPostLogRecord {
	return {
		id: String(raw._id),
		userId: String(raw.userId),
		postId: raw.postId,
		platform: raw.platform,
		status: raw.status,
		externalId: raw.externalId ?? null,
		externalUrl: raw.externalUrl ?? null,
		error: raw.error ?? null,
		createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(),
	};
}

export function mongoUserSocialsStore(): UserSocialsStore {
	return {
		async listByUser(userId) {
			await connected();
			const rows = await UserSocialAccount.find({ userId })
				.sort({ platform: 1 })
				.lean<RawAccount[]>();
			return rows.map(toAccount);
		},
		async upsert(input) {
			await connected();
			const row = await UserSocialAccount.findOneAndUpdate(
				{ userId: input.userId, platform: input.platform },
				{
					$set: {
						connectionMode: input.connectionMode,
						handle: input.handle,
						instanceUrl: input.instanceUrl,
						resourceRef: input.resourceRef,
						encryptedSecret: input.encryptedSecret,
						autoCrossPost: input.autoCrossPost,
						includePostLink: input.includePostLink,
					},
				},
				{ new: true, upsert: true }
			).lean<RawAccount>();
			return toAccount(row);
		},
		async remove(userId, platform) {
			await connected();
			const res = await UserSocialAccount.deleteOne({ userId, platform });
			return res.deletedCount > 0;
		},
		async updateDeliveryState(userId, platform, state) {
			await connected();
			await UserSocialAccount.updateOne(
				{ userId, platform },
				{
					$set: {
						lastError: state.lastError,
						...(state.lastPostedAt !== undefined
							? { lastPostedAt: state.lastPostedAt }
							: {}),
					},
				}
			);
		},
		async recordLog(input) {
			await connected();
			const created = await CrossPostLog.create(input);
			return toLog(created.toObject() as RawLog);
		},
		async listLogs(userId, limit = 15) {
			await connected();
			const rows = await CrossPostLog.find({ userId })
				.sort({ createdAt: -1 })
				.limit(limit)
				.lean<RawLog[]>();
			return rows.map(toLog);
		},
	};
}

export function memoryUserSocialsStore(): UserSocialsStore {
	const accounts = new Map<string, UserSocialAccountRecord>();
	const logs: CrossPostLogRecord[] = [];
	let seq = 1;
	const keyOf = (userId: string, platform: ProSocialPlatform) =>
		`${userId}:${platform}`;

	return {
		async listByUser(userId) {
			return [...accounts.values()]
				.filter((row) => row.userId === userId)
				.map((row) => ({ ...row }));
		},
		async upsert(input) {
			const key = keyOf(input.userId, input.platform);
			const existing = accounts.get(key);
			const next: UserSocialAccountRecord = {
				id: existing?.id ?? `soc-${seq++}`,
				userId: input.userId,
				platform: input.platform,
				connectionMode: input.connectionMode,
				handle: input.handle,
				instanceUrl: input.instanceUrl,
				resourceRef: input.resourceRef,
				encryptedSecret: input.encryptedSecret,
				autoCrossPost: input.autoCrossPost,
				includePostLink: input.includePostLink,
				lastPostedAt: existing?.lastPostedAt ?? null,
				lastError: existing?.lastError ?? null,
				updatedAt: new Date(),
			};
			accounts.set(key, next);
			return { ...next };
		},
		async remove(userId, platform) {
			return accounts.delete(keyOf(userId, platform));
		},
		async updateDeliveryState(userId, platform, state) {
			const row = accounts.get(keyOf(userId, platform));
			if (!row) {
				return;
			}
			row.lastError = state.lastError;
			if (state.lastPostedAt !== undefined) {
				row.lastPostedAt = state.lastPostedAt;
			}
		},
		async recordLog(input) {
			const record: CrossPostLogRecord = {
				id: `xlog-${seq++}`,
				...input,
				createdAt: new Date(),
			};
			logs.unshift(record);
			return { ...record };
		},
		async listLogs(userId, limit = 15) {
			return logs
				.filter((l) => l.userId === userId)
				.slice(0, limit)
				.map((l) => ({ ...l }));
		},
	};
}
