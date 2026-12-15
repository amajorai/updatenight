import type {
	ProDiscordInviteRecord,
	ProDiscordStore,
} from "@updatenight/db/pro-discord";
import type { Tier } from "@updatenight/types";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const REQUEST_TIMEOUT_MS = 12_000;
export const PRO_DISCORD_INVITE_TTL_SECONDS = 24 * 60 * 60;
export const PRO_DISCORD_MAX_MINTS_PER_DAY = 3;

export interface ProDiscordEnv {
	DISCORD_BOT_TOKEN?: string;
	DISCORD_PRO_CHANNEL_ID?: string;
	DISCORD_PRO_GUILD_ID?: string;
	DISCORD_PRO_GUILD_NAME?: string;
	DISCORD_PRO_ROLE_ID?: string;
}

export interface ProDiscordConfig {
	botToken: string;
	channelId: string;
	guildId: string | null;
	guildName: string | null;
	roleId: string | null;
}

export interface ProDiscordConfigSummary {
	configured: boolean;
	guildName: string | null;
	hasBotToken: boolean;
	hasChannelId: boolean;
	hasGuildId: boolean;
	hasRoleId: boolean;
}

export interface DiscordInviteApiResult {
	code: string;
	expiresAt: Date;
	guildId: string | null;
	guildName: string | null;
	url: string;
}

export interface ProDiscordApiClient {
	createInvite(
		config: ProDiscordConfig,
		maxAgeSeconds?: number
	): Promise<DiscordInviteApiResult>;
	revokeInvite(config: ProDiscordConfig, code: string): Promise<boolean>;
}

export class ProDiscordError extends Error {
	readonly reason: string;
	readonly status: number;
	constructor(status: number, reason: string, message: string) {
		super(message);
		this.name = "ProDiscordError";
		this.status = status;
		this.reason = reason;
	}
}

function isSet(value: string | undefined): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

export function readProDiscordConfig(
	source: ProDiscordEnv
): ProDiscordConfig | null {
	if (!(isSet(source.DISCORD_BOT_TOKEN) && isSet(source.DISCORD_PRO_CHANNEL_ID))) {
		return null;
	}
	return {
		botToken: source.DISCORD_BOT_TOKEN.trim(),
		channelId: source.DISCORD_PRO_CHANNEL_ID.trim(),
		guildId: source.DISCORD_PRO_GUILD_ID?.trim() || null,
		guildName: source.DISCORD_PRO_GUILD_NAME?.trim() || null,
		roleId: source.DISCORD_PRO_ROLE_ID?.trim() || null,
	};
}

export function summarizeProDiscordConfig(
	source: ProDiscordEnv
): ProDiscordConfigSummary {
	const hasBotToken = isSet(source.DISCORD_BOT_TOKEN);
	const hasChannelId = isSet(source.DISCORD_PRO_CHANNEL_ID);
	return {
		configured: hasBotToken && hasChannelId,
		hasBotToken,
		hasChannelId,
		hasGuildId: isSet(source.DISCORD_PRO_GUILD_ID),
		hasRoleId: isSet(source.DISCORD_PRO_ROLE_ID),
		guildName: source.DISCORD_PRO_GUILD_NAME?.trim() || null,
	};
}

export function isEligibleForProDiscord(tier: Tier): boolean {
	return tier !== "free";
}

export function createProDiscordApiClient(
	fetchImpl: typeof fetch = fetch
): ProDiscordApiClient {
	const headersFor = (token: string) => ({
		Accept: "application/json",
		Authorization: `Bot ${token}`,
		"Content-Type": "application/json",
		"User-Agent": "UpdateNight (https://updatenight.com, 1.0)",
	});

	return {
		async createInvite(
			config,
			maxAgeSeconds = PRO_DISCORD_INVITE_TTL_SECONDS
		) {
			const res = await fetchImpl(
				`${DISCORD_API_BASE}/channels/${encodeURIComponent(config.channelId)}/invites`,
				{
					method: "POST",
					headers: headersFor(config.botToken),
					body: JSON.stringify({
						max_age: maxAgeSeconds,
						max_uses: 1,
						unique: true,
					}),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			const data = (await res.json().catch(() => null)) as {
				code?: string;
				expires_at?: string | null;
				guild?: { id?: string; name?: string };
				message?: string;
			} | null;
			if (!res.ok || !data?.code) {
				throw new ProDiscordError(
					502,
					"discord_upstream_error",
					data?.message
						? `Discord rejected the invite request: ${data.message}`
						: "Discord could not create an invite right now."
				);
			}
			const expiresAt = data.expires_at
				? new Date(data.expires_at)
				: new Date(Date.now() + maxAgeSeconds * 1000);
			return {
				code: data.code,
				url: `https://discord.gg/${data.code}`,
				expiresAt,
				guildId: data.guild?.id ?? config.guildId,
				guildName: data.guild?.name ?? config.guildName,
			};
		},

		async revokeInvite(config, code) {
			const res = await fetchImpl(
				`${DISCORD_API_BASE}/invites/${encodeURIComponent(code)}`,
				{
					method: "DELETE",
					headers: headersFor(config.botToken),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			return res.ok || res.status === 404;
		},
	};
}

export interface ProDiscordStatus {
	activeInvite: {
		code: string;
		createdAt: string;
		expiresAt: string;
		maxUses: number;
		url: string;
	} | null;
	configured: boolean;
	eligible: boolean;
	guildName: string | null;
	tier: Tier;
}

export interface ProDiscordDeps {
	api: ProDiscordApiClient;
	getTier(userId: string): Promise<Tier>;
	settings(): Promise<ProDiscordEnv>;
	store(): Promise<ProDiscordStore>;
}

function serializeInvite(invite: ProDiscordInviteRecord) {
	return {
		code: invite.code,
		url: invite.url,
		maxUses: invite.maxUses,
		expiresAt: invite.expiresAt.toISOString(),
		createdAt: invite.createdAt.toISOString(),
	};
}

export async function getMemberProDiscordStatus(
	deps: ProDiscordDeps,
	userId: string
): Promise<ProDiscordStatus> {
	const [tier, settings, store] = await Promise.all([
		deps.getTier(userId),
		deps.settings(),
		deps.store(),
	]);
	const summary = summarizeProDiscordConfig(settings);
	const eligible = isEligibleForProDiscord(tier);
	if (!eligible) {
		return {
			tier,
			eligible: false,
			configured: summary.configured,
			guildName: summary.guildName,
			activeInvite: null,
		};
	}
	const active = await store.findActiveByUser(userId);
	return {
		tier,
		eligible: true,
		configured: summary.configured,
		guildName: active?.guildName ?? summary.guildName,
		activeInvite: active ? serializeInvite(active) : null,
	};
}

export async function claimMemberProDiscordInvite(
	deps: ProDiscordDeps,
	userId: string,
	options: { rotate?: boolean } = {}
): Promise<ProDiscordStatus> {
	const [tier, settings, store] = await Promise.all([
		deps.getTier(userId),
		deps.settings(),
		deps.store(),
	]);
	if (!isEligibleForProDiscord(tier)) {
		throw new ProDiscordError(
			403,
			"pro_required",
			"An active Pro plan is required to join the private Discord group."
		);
	}
	const config = readProDiscordConfig(settings);
	if (!config) {
		throw new ProDiscordError(
			503,
			"discord_not_configured",
			"Private Discord invites are not configured on this server yet."
		);
	}

	const existing = await store.findActiveByUser(userId);
	if (existing && !options.rotate) {
		return {
			tier,
			eligible: true,
			configured: true,
			guildName: existing.guildName ?? config.guildName,
			activeInvite: serializeInvite(existing),
		};
	}

	const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const mintedToday = await store.countCreatedSince(userId, since);
	if (mintedToday >= PRO_DISCORD_MAX_MINTS_PER_DAY) {
		throw new ProDiscordError(
			429,
			"invite_rate_limited",
			"You reached the daily limit for new Discord invites. Try again tomorrow."
		);
	}

	if (existing && options.rotate) {
		await deps.api.revokeInvite(config, existing.code).catch(() => false);
		await store.markRevoked(existing.code);
	}

	const created = await deps.api.createInvite(
		config,
		PRO_DISCORD_INVITE_TTL_SECONDS
	);
	const saved = await store.create({
		userId,
		code: created.code,
		url: created.url,
		channelId: config.channelId,
		guildId: created.guildId,
		guildName: created.guildName,
		maxUses: 1,
		expiresAt: created.expiresAt,
	});
	return {
		tier,
		eligible: true,
		configured: true,
		guildName: saved.guildName ?? config.guildName,
		activeInvite: serializeInvite(saved),
	};
}

export async function revokeAdminProDiscordInvite(
	deps: Pick<ProDiscordDeps, "api" | "settings" | "store">,
	code: string
): Promise<boolean> {
	const [settings, store] = await Promise.all([deps.settings(), deps.store()]);
	const existing = await store.findByCode(code);
	if (!existing) {
		return false;
	}
	const config = readProDiscordConfig(settings);
	if (config) {
		await deps.api.revokeInvite(config, code).catch(() => false);
	}
	await store.markRevoked(code);
	return true;
}

export function defaultProDiscordDeps(): ProDiscordDeps {
	return {
		api: createProDiscordApiClient(),
		async getTier(userId) {
			const { getTier } = await import("@updatenight/billing");
			return getTier(userId);
		},
		async settings() {
			const { env } = await import("@updatenight/env/server");
			return {
				DISCORD_BOT_TOKEN: env.DISCORD_BOT_TOKEN,
				DISCORD_PRO_CHANNEL_ID: env.DISCORD_PRO_CHANNEL_ID,
				DISCORD_PRO_GUILD_ID: env.DISCORD_PRO_GUILD_ID,
				DISCORD_PRO_GUILD_NAME: env.DISCORD_PRO_GUILD_NAME,
				DISCORD_PRO_ROLE_ID: env.DISCORD_PRO_ROLE_ID,
			};
		},
		async store() {
			const { mongoProDiscordStore } = await import(
				"@updatenight/db/pro-discord"
			);
			return mongoProDiscordStore();
		},
	};
}
