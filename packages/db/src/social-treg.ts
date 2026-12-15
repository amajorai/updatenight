import { AuditLog } from "./models/audit-log.model.ts";
import { SocialDispatch } from "./models/social-dispatch.model.ts";
import {
	TregConfig,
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

export interface SocialTregStore {
	getConfig(): Promise<TregConfigRecord | null>;
	listDispatches(limit?: number): Promise<SocialDispatchRecord[]>;
	logAudit(
		actorId: string,
		action: string,
		meta?: Record<string, unknown>
	): Promise<void>;
	recordDispatch(input: {
		actorId: string;
		linkUrl: string | null;
		mediaUrl: string | null;
		results: SocialDispatchResultRecord[];
		text: string;
	}): Promise<SocialDispatchRecord>;
	saveConfig(config: TregConfigRecord): Promise<void>;
}

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

function defaultConfig(): TregConfigRecord {
	return {
		baseUrl: "https://treg.to",
		encryptedToken: null,
		tokenHint: null,
		accountEmail: null,
		orgSlug: null,
		orgName: null,
		connectedBy: null,
		connectedAt: null,
		accounts: [],
	};
}

interface RawConfig {
	accountEmail?: string | null;
	accounts?: TregAccountTarget[];
	baseUrl?: string;
	connectedAt?: Date | null;
	connectedBy?: string | null;
	encryptedToken?: string | null;
	orgName?: string | null;
	orgSlug?: string | null;
	tokenHint?: string | null;
}

function toConfig(raw: RawConfig | null): TregConfigRecord | null {
	if (!raw) {
		return null;
	}
	return {
		baseUrl: raw.baseUrl || "https://treg.to",
		encryptedToken: raw.encryptedToken ?? null,
		tokenHint: raw.tokenHint ?? null,
		accountEmail: raw.accountEmail ?? null,
		orgSlug: raw.orgSlug ?? null,
		orgName: raw.orgName ?? null,
		connectedBy: raw.connectedBy ?? null,
		connectedAt: raw.connectedAt ? new Date(raw.connectedAt) : null,
		accounts: (raw.accounts ?? []).map((item) => ({
			id: item.id,
			platform: item.platform,
			label: item.label,
			handle: item.handle ?? "",
			tregConnectionId:
				typeof item.tregConnectionId === "number"
					? item.tregConnectionId
					: null,
			resourceRef: item.resourceRef ?? "",
			enabled: item.enabled !== false,
			defaultSuffix: item.defaultSuffix ?? "",
			maxLength: typeof item.maxLength === "number" ? item.maxLength : 280,
			updatedAt: item.updatedAt ? new Date(item.updatedAt) : new Date(),
		})),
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
			sentAt: result.sentAt ? new Date(result.sentAt) : new Date(),
		})),
		createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(),
	};
}

export function mongoSocialTregStore(): SocialTregStore {
	return {
		async getConfig() {
			await connected();
			const raw = await TregConfig.findOne({ key: "default" }).lean<RawConfig | null>();
			return toConfig(raw);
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
			await connected();
			await AuditLog.create({ actorId, action, meta });
		},
	};
}

export function memorySocialTregStore(
	initial?: Partial<TregConfigRecord>
): SocialTregStore & {
	audits: { action: string; actorId: string; meta: Record<string, unknown> }[];
} {
	let config: TregConfigRecord | null = initial
		? { ...defaultConfig(), ...initial }
		: null;
	const dispatches: SocialDispatchRecord[] = [];
	const audits: {
		action: string;
		actorId: string;
		meta: Record<string, unknown>;
	}[] = [];
	let seq = 1;

	return {
		audits,
		async getConfig() {
			return config
				? { ...config, accounts: config.accounts.map((a) => ({ ...a })) }
				: null;
		},
		async saveConfig(next) {
			config = { ...next, accounts: next.accounts.map((a) => ({ ...a })) };
		},
		async recordDispatch(input) {
			const record: SocialDispatchRecord = {
				id: `dispatch-${seq++}`,
				actorId: input.actorId,
				text: input.text,
				linkUrl: input.linkUrl,
				mediaUrl: input.mediaUrl,
				results: input.results.map((r) => ({ ...r })),
				createdAt: new Date(),
			};
			dispatches.unshift(record);
			return record;
		},
		async listDispatches(limit = 20) {
			return dispatches.slice(0, limit);
		},
		async logAudit(actorId, action, meta = {}) {
			audits.push({ actorId, action, meta });
		},
	};
}
