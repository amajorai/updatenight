import { MIN_SECRET_KEY_LENGTH } from "../secret-box.ts";

/**
 * The private Discord group of Pro members and its switch. Off unless
 * DISCORD_PRO_ENABLED is exactly "true" and every setting below it is there,
 * so a server without them behaves as before: no route answers, no job runs
 * and no page mentions the group.
 *
 * The bot is its own (DISCORD_PRO_BOT_TOKEN), not the one that reads channels
 * for the news: this one may add and remove people, that one only reads.
 */
export const PRO_DISCORD_ENV = "DISCORD_PRO_ENABLED";

type EnvSource = Record<string, string | undefined>;

export interface ProDiscordConfig {
	botToken: string;
	clientId: string;
	/** Also the key that seals a member's Discord token until they are in. */
	clientSecret: string;
	guildId: string;
	roleId: string;
	/** The web origin; Discord sends the member back to it. */
	siteOrigin: string;
}

const DISCORD_ID = /^\d{17,20}$/;

function value(source: EnvSource, name: string): string {
	return source[name]?.trim() ?? "";
}

function webOrigin(raw: string): string | null {
	try {
		const url = new URL(raw);
		return url.protocol === "https:" || url.protocol === "http:"
			? url.origin
			: null;
	} catch {
		return null;
	}
}

export function proDiscordConfig(
	source: EnvSource = process.env
): ProDiscordConfig | null {
	if (value(source, PRO_DISCORD_ENV) !== "true") {
		return null;
	}
	const botToken = value(source, "DISCORD_PRO_BOT_TOKEN");
	const clientId = value(source, "DISCORD_PRO_CLIENT_ID");
	const clientSecret = value(source, "DISCORD_PRO_CLIENT_SECRET");
	const guildId = value(source, "DISCORD_PRO_GUILD_ID");
	const roleId = value(source, "DISCORD_PRO_ROLE_ID");
	const siteOrigin = webOrigin(value(source, "CORS_ORIGIN"));
	if (
		!(botToken && siteOrigin) ||
		clientSecret.length < MIN_SECRET_KEY_LENGTH ||
		![clientId, guildId, roleId].every((id) => DISCORD_ID.test(id)) ||
		// The role with the server's own id is @everyone: it opens nothing.
		roleId === guildId
	) {
		return null;
	}
	return { botToken, clientId, clientSecret, guildId, roleId, siteOrigin };
}

/** Whether pages may offer the group. */
export function proDiscordOn(source: EnvSource = process.env): boolean {
	return proDiscordConfig(source) !== null;
}

/** The address Discord sends the member back to; it must be in the app. */
export function proDiscordRedirectUri(config: ProDiscordConfig): string {
	return `${config.siteOrigin}/api/pro-discord/callback`;
}
