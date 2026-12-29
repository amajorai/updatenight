/**
 * The private Discord group of Pro members. Off until the server has its
 * settings (packages/api/src/lib/pro-discord/config.ts); while it is off
 * /api/pro-discord answers 404 and no page mentions the group.
 */

/**
 * Where a member's place stands: `joining` while the server still adds them,
 * `left` when they left the server themselves, `ended` after Pro ended.
 */
export const PRO_DISCORD_STATES = [
	"none",
	"joining",
	"joined",
	"failed",
	"left",
	"ended",
] as const;

export type ProDiscordState = (typeof PRO_DISCORD_STATES)[number];

/** Why a join did not work, or why it still waits. */
export const PRO_DISCORD_REASONS = [
	"banned",
	"cancelled",
	"discord_busy",
	"discord_taken",
	"sign_in_again",
	"too_many_servers",
] as const;

export type ProDiscordReason = (typeof PRO_DISCORD_REASONS)[number];

/** What GET /api/pro-discord/me answers. */
export interface MyProDiscord {
	/** When the place ends, once Pro has ended; null while Pro runs. */
	endsAt: string | null;
	/** The member's own Discord name; null while no account is linked. */
	name: string | null;
	/** Whether the plan includes the group right now. */
	pro: boolean;
	reason: ProDiscordReason | null;
	state: ProDiscordState;
	/** Opens the server in Discord; null unless the member has joined. */
	url: string | null;
}

/** What POST /api/pro-discord/join answers: Discord's own sign-in page. */
export interface ProDiscordJoinStart {
	url: string;
}
