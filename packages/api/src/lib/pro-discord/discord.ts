import type { ProDiscordReason } from "@updatenight/types/pro-discord";
import { z } from "zod";
import { type ProDiscordConfig, proDiscordRedirectUri } from "./config.ts";

/**
 * The few Discord calls of the Pro group. Every address is fixed and every id
 * is a number checked before, so nothing a member sends picks where a request
 * goes. Errors carry Discord's status and code only, never a token.
 */

const API = "https://discord.com/api/v10";
const AUTHORIZE = "https://discord.com/oauth2/authorize";
/** Who they are, and the right to add them to the server. */
const SCOPES = ["identify", "guilds.join"] as const;
const REQUEST_TIMEOUT_MS = 12_000;
const NAME_MAX = 100;

const UNKNOWN_MEMBER = 10_007;
const UNKNOWN_USER = 10_013;
const BANNED = 40_007;
const TOO_MANY_SERVERS = 30_001;
const BAD_ACCESS_TOKEN = 50_025;

export class DiscordError extends Error {
	readonly code: number | null;
	readonly status: number;

	constructor(status: number, code: number | null = null) {
		super(`Discord answered ${status}${code === null ? "" : ` (${code})`}`);
		this.name = "DiscordError";
		this.code = code;
		this.status = status;
	}
}

/**
 * The reason when asking again cannot help until the member does something;
 * null for everything that a later try may fix.
 */
export function finalReason(error: unknown): ProDiscordReason | null {
	if (!(error instanceof DiscordError)) {
		return null;
	}
	switch (error.code) {
		case BANNED:
			return "banned";
		case TOO_MANY_SERVERS:
			return "too_many_servers";
		case BAD_ACCESS_TOKEN:
			return "sign_in_again";
		default:
			return null;
	}
}

export interface GroupMember {
	joinedAt: Date;
	roles: string[];
}

export interface DiscordSignIn {
	accessToken: string;
	expiresAt: Date;
	id: string;
	name: string;
}

/** What the routes and the job ask Discord; tests give a fake one. */
export interface DiscordGroup {
	/** Adds the account with the role; null when it is already in. */
	add(input: {
		accessToken: string;
		guildId: string;
		roleId: string;
		userId: string;
	}): Promise<GroupMember | null>;
	addRole(guildId: string, userId: string, roleId: string): Promise<void>;
	kick(guildId: string, userId: string): Promise<void>;
	/** The account in the server; null when it is not there. */
	member(guildId: string, userId: string): Promise<GroupMember | null>;
	removeRole(guildId: string, userId: string, roleId: string): Promise<void>;
	signIn(code: string): Promise<DiscordSignIn>;
}

const errorShape = z.object({ code: z.number() });
const memberShape = z.object({
	joined_at: z.string().datetime({ offset: true }),
	roles: z.array(z.string()),
});
const tokenShape = z.object({
	access_token: z.string().min(1).max(2048),
	expires_in: z.number().int().positive(),
	scope: z.string(),
});
const userShape = z.object({
	global_name: z.string().nullish(),
	id: z.string().regex(/^\d{17,20}$/),
	username: z.string(),
});

/** Discord's own sign-in page for one join. */
export function authorizeUrl(config: ProDiscordConfig, state: string): string {
	const url = new URL(AUTHORIZE);
	url.searchParams.set("client_id", config.clientId);
	url.searchParams.set("redirect_uri", proDiscordRedirectUri(config));
	url.searchParams.set("response_type", "code");
	url.searchParams.set("scope", SCOPES.join(" "));
	url.searchParams.set("state", state);
	// Always shows which Discord account is about to join.
	url.searchParams.set("prompt", "consent");
	return url.toString();
}

function readMember(value: unknown): GroupMember {
	const member = memberShape.parse(value);
	return { joinedAt: new Date(member.joined_at), roles: member.roles };
}

async function failure(response: Response): Promise<DiscordError> {
	const body = errorShape.safeParse(await response.json().catch(() => null));
	return new DiscordError(
		response.status,
		body.success ? body.data.code : null
	);
}

export function createDiscordGroup(
	config: ProDiscordConfig,
	fetchImpl: typeof fetch = fetch
): DiscordGroup {
	const send = (path: string, init: RequestInit) =>
		fetchImpl(`${API}${path}`, {
			...init,
			redirect: "error",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});

	const asBot = (method: string, path: string, body?: unknown) =>
		send(path, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				Authorization: `Bot ${config.botToken}`,
				// Shown to the server's staff in Discord's audit log.
				"X-Audit-Log-Reason": "Update Night Pro",
				...(body === undefined ? {} : { "Content-Type": "application/json" }),
			},
			method,
		});

	const memberPath = (guildId: string, userId: string) =>
		`/guilds/${guildId}/members/${userId}`;

	// Taking something from an account that is not there is done already.
	const takeFrom = async (path: string) => {
		const response = await asBot("DELETE", path);
		if (response.ok) {
			return;
		}
		const error = await failure(response);
		if (error.code !== UNKNOWN_MEMBER && error.code !== UNKNOWN_USER) {
			throw error;
		}
	};

	return {
		add: async ({ accessToken, guildId, roleId, userId }) => {
			const response = await asBot("PUT", memberPath(guildId, userId), {
				access_token: accessToken,
				roles: [roleId],
			});
			if (response.status === 204) {
				return null;
			}
			if (!response.ok) {
				throw await failure(response);
			}
			return readMember(await response.json());
		},
		addRole: async (guildId, userId, roleId) => {
			const response = await asBot(
				"PUT",
				`${memberPath(guildId, userId)}/roles/${roleId}`
			);
			if (!response.ok) {
				throw await failure(response);
			}
		},
		kick: (guildId, userId) => takeFrom(memberPath(guildId, userId)),
		member: async (guildId, userId) => {
			const response = await asBot("GET", memberPath(guildId, userId));
			if (response.ok) {
				return readMember(await response.json());
			}
			const error = await failure(response);
			if (error.code === UNKNOWN_MEMBER || error.code === UNKNOWN_USER) {
				return null;
			}
			throw error;
		},
		removeRole: (guildId, userId, roleId) =>
			takeFrom(`${memberPath(guildId, userId)}/roles/${roleId}`),
		signIn: async (code) => {
			const answer = await send("/oauth2/token", {
				body: new URLSearchParams({
					client_id: config.clientId,
					client_secret: config.clientSecret,
					code,
					grant_type: "authorization_code",
					redirect_uri: proDiscordRedirectUri(config),
				}),
				method: "POST",
			});
			if (!answer.ok) {
				throw await failure(answer);
			}
			const token = tokenShape.parse(await answer.json());
			const granted = new Set(token.scope.split(" "));
			if (!SCOPES.every((scope) => granted.has(scope))) {
				throw new DiscordError(403);
			}
			const who = await send("/users/@me", {
				headers: { Authorization: `Bearer ${token.access_token}` },
			});
			if (!who.ok) {
				throw await failure(who);
			}
			const user = userShape.parse(await who.json());
			return {
				accessToken: token.access_token,
				expiresAt: new Date(Date.now() + token.expires_in * 1000),
				id: user.id,
				name: (user.global_name || user.username).slice(0, NAME_MAX),
			};
		},
	};
}
