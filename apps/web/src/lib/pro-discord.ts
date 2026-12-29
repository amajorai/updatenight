import {
	type MyProDiscord,
	PRO_DISCORD_REASONS,
	PRO_DISCORD_STATES,
	type ProDiscordReason,
} from "@updatenight/types/pro-discord";
import { apiBase } from "./api-base";
import { isRecord } from "./is-record";

/**
 * The browser client of /api/pro-discord, the private Discord group of Pro.
 * Calls answer a value instead of throwing, and the card shows a short
 * message for what did not work.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const DISCORD_SIGN_IN = "https://discord.com/oauth2/authorize?";
const DISCORD_SERVER = "https://discord.com/channels/";

const textOrNull = (value: unknown): value is string | null =>
	value === null || typeof value === "string";

/** Reads GET /api/pro-discord/me; null when it is not in its shape. */
export function readMyProDiscord(value: unknown): MyProDiscord | null {
	if (!isRecord(value)) {
		return null;
	}
	const { endsAt, name, pro, url } = value;
	const state = PRO_DISCORD_STATES.find((known) => known === value.state);
	const reason =
		PRO_DISCORD_REASONS.find((known) => known === value.reason) ?? null;
	if (
		!(state && textOrNull(endsAt) && textOrNull(name) && textOrNull(url)) ||
		typeof pro !== "boolean"
	) {
		return null;
	}
	return {
		endsAt,
		name,
		pro,
		reason,
		state,
		url: url?.startsWith(DISCORD_SERVER) ? url : null,
	};
}

/** The member's place; "off" when this server does not offer the group. */
export async function loadMyProDiscord(): Promise<MyProDiscord | "off" | null> {
	try {
		const response = await fetch(`${apiBase()}/api/pro-discord/me`, {
			cache: "no-store",
			credentials: "include",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (response.status === 404) {
			return "off";
		}
		return response.ok ? readMyProDiscord(await response.json()) : null;
	} catch {
		return null;
	}
}

export type JoinStart = { url: string } | { error: string };

const JOIN_ERRORS: Record<number, string> = {
	403: "The Discord group is part of Pro.",
	409: "You have already joined. Reload the page to see it.",
	429: "Too many tries. Please wait an hour and try again.",
};
const JOIN_FAILED = "That did not work. Please try again in a few minutes.";

/** Starts a join: the address of Discord's own sign-in page, or an error. */
export async function startProDiscordJoin(): Promise<JoinStart> {
	try {
		const response = await fetch(`${apiBase()}/api/pro-discord/join`, {
			cache: "no-store",
			credentials: "include",
			method: "POST",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) {
			return { error: JOIN_ERRORS[response.status] ?? JOIN_FAILED };
		}
		const answer: unknown = await response.json();
		return isRecord(answer) &&
			typeof answer.url === "string" &&
			answer.url.startsWith(DISCORD_SIGN_IN)
			? { url: answer.url }
			: { error: JOIN_FAILED };
	} catch {
		return { error: JOIN_FAILED };
	}
}

const REASON_TEXT: Record<ProDiscordReason, string> = {
	banned: "This Discord account is banned from the server.",
	cancelled: "You closed the Discord sign-in before it was done.",
	discord_busy: "Discord did not answer as expected.",
	discord_taken: "This Discord account already belongs to another member.",
	sign_in_again:
		"The Discord sign-in is no longer valid. Please sign in again.",
	too_many_servers:
		"Your Discord account is in the most servers Discord allows. Leave one and try again.",
};

const END_DATE = new Intl.DateTimeFormat("en-US", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
	year: "numeric",
});

export interface ProDiscordText {
	/** The label of the join button; null when there is nothing to press. */
	action: string | null;
	/** Whether `message` tells about something that went wrong. */
	failed: boolean;
	message: string;
}

/** The words of the card for where the member's place stands. */
export function proDiscordText(place: MyProDiscord): ProDiscordText {
	const account = place.name ?? "Your Discord account";
	switch (place.state) {
		case "joined":
			return {
				action: null,
				failed: false,
				message: place.endsAt
					? `Pro has ended. ${account} stays in the server until ${END_DATE.format(new Date(place.endsAt))}.`
					: `${account} is in the server.`,
			};
		case "joining":
			return place.reason
				? {
						action: "Retry",
						failed: true,
						message: `${REASON_TEXT[place.reason]} We keep trying, or you can sign in again.`,
					}
				: {
						action: null,
						failed: false,
						message: `Adding ${account} to the server. This takes a moment.`,
					};
		case "failed":
			return {
				action: "Retry",
				failed: true,
				message: REASON_TEXT[place.reason ?? "discord_busy"],
			};
		case "left":
			return {
				action: "Join",
				failed: false,
				message: "You left the server. You can join again at any time.",
			};
		default:
			return {
				action: "Join",
				failed: false,
				message: "Sign in to Discord once, and we add your account.",
			};
	}
}

/** Members with Pro see the card, and those whose place still runs. */
export function showsProDiscord(place: MyProDiscord): boolean {
	return place.pro || place.state === "joined" || place.state === "joining";
}
