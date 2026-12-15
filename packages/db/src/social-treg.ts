// Storage for the admin Socials page (#139): the Treg sign-in (the token is
// only ever stored encrypted, by the API), the accounts admins post to, and
// the posts sent. The API reads it through SocialTregStore so its tests can
// use the in-memory store in social-treg-memory-store.ts.

import { AuditLog } from "./models/audit-log.model.ts";
import { SocialDispatch } from "./models/social-dispatch.model.ts";
import {
	TregConfig,
	type TregSocialPlatform,
} from "./models/treg-config.model.ts";
import { isObjectId } from "./object-id.ts";

// Re-exported so the API can read them without loading the db entry point.
export {
	TREG_SOCIAL_PLATFORMS,
	type TregSocialPlatform,
} from "./models/treg-config.model.ts";

export interface TregAccountTarget {
	defaultSuffix: string;
	enabled: boolean;
	handle: string;
	id: string;
	label: string;
	maxLength: number;
	platform: TregSocialPlatform;
	resourceRef: string;
	tregConnectionId: number | null;
	updatedAt: Date;
}

export interface TregConfigRecord {
	accountEmail: string | null;
	accounts: TregAccountTarget[];
	baseUrl: string;
	connectedAt: Date | null;
	connectedBy: string | null;
	encryptedToken: string | null;
	orgName: string | null;
	orgSlug: string | null;
	tokenHint: string | null;
}

export interface SocialDispatchResultRecord {
	accountId: string;
	costUsd: number | null;
	error: string | null;
	externalId: string | null;
	externalUrl: string | null;
	label: string;
	platform: TregSocialPlatform;
	sentAt: Date;
	status: "sent" | "failed";
}

export interface SocialDispatchRecord {
	actorId: string;
	createdAt: Date;
	id: string;
	linkUrl: string | null;
	mediaUrl: string | null;
	results: SocialDispatchResultRecord[];
	text: string;
}

export interface NewSocialDispatch {
	actorId: string;
	linkUrl: string | null;
	mediaUrl: string | null;
	results: SocialDispatchResultRecord[];
	text: string;
}

export interface SocialTregStore {
	getConfig(): Promise<TregConfigRecord | null>;
	listDispatches(limit?: number): Promise<SocialDispatchRecord[]>;
	logAudit(
		actorId: string,
		action: string,
		meta?: Record<string, unknown>
	): Promise<void>;
	recordDispatch(input: NewSocialDispatch): Promise<SocialDispatchRecord>;
	saveConfig(config: TregConfigRecord): Promise<void>;
}

export const DEFAULT_TREG_CONFIG: Readonly<TregConfigRecord> = Object.freeze({
	baseUrl: "https://treg.to",
	encryptedToken: null,
	tokenHint: null,
	accountEmail: null,
	orgSlug: null,
	orgName: null,
	connectedBy: null,
	connectedAt: null,
	accounts: [],
});

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

interface RawConfig {
	accountEmail?: string | null;
	accounts?: Partial<TregAccountTarget>[];
	baseUrl?: string;
	connectedAt?: Date | null;
	connectedBy?: string | null;
	encryptedToken?: string | null;
	orgName?: string | null;
	orgSlug?: string | null;
	tokenHint?: string | null;
}

function toAccount(item: Partial<TregAccountTarget>): TregAccountTarget | null {
	if (!(item.id && item.platform && item.label)) {
		return null;
	}
	return {
		id: item.id,
		platform: item.platform,
		label: item.label,
		handle: item.handle ?? "",
		tregConnectionId:
			typeof item.tregConnectionId === "number" ? item.tregConnectionId : null,
		resourceRef: item.resourceRef ?? "",
		enabled: item.enabled !== false,
		defaultSuffix: item.defaultSuffix ?? "",
		maxLength: typeof item.maxLength === "number" ? item.maxLength : 280,
		updatedAt: item.updatedAt ? new Date(item.updatedAt) : new Date(0),
	};
}

export function toTregConfig(raw: RawConfig | null): TregConfigRecord | null {
	if (!raw) {
		return null;
	}
	return {
		baseUrl: raw.baseUrl || DEFAULT_TREG_CONFIG.baseUrl,
		encryptedToken: raw.encryptedToken ?? null,
		tokenHint: raw.tokenHint ?? null,
		accountEmail: raw.accountEmail ?? null,
		orgSlug: raw.orgSlug ?? null,
		orgName: raw.orgName ?? null,
		connectedBy: raw.connectedBy ?? null,
		connectedAt: raw.connectedAt ? new Date(raw.connectedAt) : null,
		accounts: (raw.accounts ?? [])
			.map(toAccount)
			.filter((item): item is TregAccountTarget => item !== null),
	};
}

interface RawDispatch {
	_id: unknown;
	actorId: string;
	createdAt?: Date;
	linkUrl?: string | null;
	mediaUrl?: string | null;
	results?: SocialDispatchResultRecord[];
	text: string;
}

function toDispatch(raw: RawDispatch): SocialDispatchRecord {
	return {
		id: String(raw._id),
		actorId: String(raw.actorId),
		text: raw.text,
		linkUrl: raw.linkUrl ?? null,
		mediaUrl: raw.mediaUrl ?? null,
		results: (raw.results ?? []).map((result) => ({
			accountId: result.accountId,
			platform: result.platform,
			label: result.label,
			status: result.status,
			externalId: result.externalId ?? null,
			externalUrl: result.externalUrl ?? null,
			error: result.error ?? null,
			costUsd: typeof result.costUsd === "number" ? result.costUsd : null,
			sentAt: result.sentAt ? new Date(result.sentAt) : new Date(0),
		})),
		createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(0),
	};
}

export function mongoSocialTregStore(): SocialTregStore {
	return {
		async getConfig() {
			await connected();
			const raw = await TregConfig.findOne({
				key: "default",
			}).lean<RawConfig | null>();
			return toTregConfig(raw);
		},
		async saveConfig(config) {
			await connected();
			await TregConfig.updateOne(
				{ key: "default" },
				{ $set: { key: "default", ...config } },
				{ upsert: true }
			);
		},
		async recordDispatch(input) {
			await connected();
			const created = await SocialDispatch.create(input);
			return toDispatch(created.toObject() as RawDispatch);
		},
		async listDispatches(limit = 20) {
			await connected();
			const rows = await SocialDispatch.find({})
				.sort({ createdAt: -1 })
				.limit(limit)
				.lean<RawDispatch[]>();
			return rows.map(toDispatch);
		},
		async logAudit(actorId, action, meta = {}) {
			// The audit log keys on user ObjectIds; skip anything else.
			if (!isObjectId(actorId)) {
				return;
			}
			await connected();
			await AuditLog.create({ actorId, action, meta });
		},
	};
}
