import {
	ProDiscordInvite,
	type ProDiscordInviteStatus,
} from "./models/pro-discord-invite.model.ts";

export interface ProDiscordInviteRecord {
	channelId: string;
	code: string;
	createdAt: Date;
	expiresAt: Date;
	guildId: string | null;
	guildName: string | null;
	id: string;
	maxUses: number;
	revokedAt: Date | null;
	status: ProDiscordInviteStatus;
	url: string;
	userId: string;
}

export interface ProDiscordStore {
	countCreatedSince(userId: string, since: Date): Promise<number>;
	create(input: {
		channelId: string;
		code: string;
		expiresAt: Date;
		guildId: string | null;
		guildName: string | null;
		maxUses: number;
		url: string;
		userId: string;
	}): Promise<ProDiscordInviteRecord>;
	findActiveByUser(
		userId: string,
		now?: Date
	): Promise<ProDiscordInviteRecord | null>;
	findByCode(code: string): Promise<ProDiscordInviteRecord | null>;
	listRecent(limit?: number): Promise<ProDiscordInviteRecord[]>;
	markRevoked(code: string, at?: Date): Promise<boolean>;
}

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

interface RawInvite {
	_id: unknown;
	channelId: string;
	code: string;
	createdAt?: Date;
	expiresAt: Date;
	guildId?: string | null;
	guildName?: string | null;
	maxUses?: number;
	revokedAt?: Date | null;
	status: ProDiscordInviteStatus;
	url: string;
	userId: string;
}

function toInvite(raw: RawInvite): ProDiscordInviteRecord {
	return {
		id: String(raw._id),
		userId: String(raw.userId),
		code: raw.code,
		url: raw.url,
		channelId: raw.channelId,
		guildId: raw.guildId ?? null,
		guildName: raw.guildName ?? null,
		status: raw.status,
		maxUses: raw.maxUses ?? 1,
		expiresAt: new Date(raw.expiresAt),
		revokedAt: raw.revokedAt ? new Date(raw.revokedAt) : null,
		createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(),
	};
}

export function mongoProDiscordStore(): ProDiscordStore {
	return {
		async findActiveByUser(userId, now = new Date()) {
			await connected();
			const raw = await ProDiscordInvite.findOne({
				userId,
				status: "active",
				expiresAt: { $gt: now },
			})
				.sort({ createdAt: -1 })
				.lean<RawInvite | null>();
			return raw ? toInvite(raw) : null;
		},
		async findByCode(code) {
			await connected();
			const raw = await ProDiscordInvite.findOne({ code }).lean<RawInvite | null>();
			return raw ? toInvite(raw) : null;
		},
		async countCreatedSince(userId, since) {
			await connected();
			return ProDiscordInvite.countDocuments({
				userId,
				createdAt: { $gte: since },
			});
		},
		async create(input) {
			await connected();
			const created = await ProDiscordInvite.create({
				...input,
				status: "active",
			});
			return toInvite(created.toObject() as RawInvite);
		},
		async markRevoked(code, at = new Date()) {
			await connected();
			const res = await ProDiscordInvite.updateOne(
				{ code, status: "active" },
				{ $set: { status: "revoked", revokedAt: at } }
			);
			return res.modifiedCount > 0;
		},
		async listRecent(limit = 25) {
			await connected();
			const rows = await ProDiscordInvite.find({})
				.sort({ createdAt: -1 })
				.limit(limit)
				.lean<RawInvite[]>();
			return rows.map(toInvite);
		},
	};
}

export function memoryProDiscordStore(): ProDiscordStore {
	const invites: ProDiscordInviteRecord[] = [];
	let seq = 1;

	return {
		async findActiveByUser(userId, now = new Date()) {
			const match = invites.find(
				(i) =>
					i.userId === userId &&
					i.status === "active" &&
					i.expiresAt.getTime() > now.getTime()
			);
			return match ? { ...match } : null;
		},
		async findByCode(code) {
			const match = invites.find((i) => i.code === code);
			return match ? { ...match } : null;
		},
		async countCreatedSince(userId, since) {
			return invites.filter(
				(i) =>
					i.userId === userId && i.createdAt.getTime() >= since.getTime()
			).length;
		},
		async create(input) {
			const record: ProDiscordInviteRecord = {
				id: `dinv-${seq++}`,
				...input,
				status: "active",
				revokedAt: null,
				createdAt: new Date(),
			};
			invites.unshift(record);
			return { ...record };
		},
		async markRevoked(code, at = new Date()) {
			const match = invites.find((i) => i.code === code && i.status === "active");
			if (!match) {
				return false;
			}
			match.status = "revoked";
			match.revokedAt = at;
			return true;
		},
		async listRecent(limit = 25) {
			return invites.slice(0, limit).map((i) => ({ ...i }));
		},
	};
}
