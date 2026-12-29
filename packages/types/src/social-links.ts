/**
 * Linked accounts: a Pro member links their own Bluesky and Mastodon
 * accounts, and a new post can go there as well. Off until the server has its
 * switch and key (packages/api/src/lib/social-links/config.ts); the account
 * section and the composer's choice are left out while it is off.
 */

export const SOCIAL_LINK_PLATFORMS = ["bluesky", "mastodon"] as const;

export type SocialLinkPlatform = (typeof SOCIAL_LINK_PLATFORMS)[number];

export const SOCIAL_LINK_PLATFORM_LABELS: Record<SocialLinkPlatform, string> = {
	bluesky: "Bluesky",
	mastodon: "Mastodon",
};

/** How many accounts one member can link. */
export const MAX_LINKED_ACCOUNTS = 5;

/** One linked account. Its token never leaves the server. */
export interface LinkedSocialAccount {
	/** "ada.bsky.social" or "ada@mastodon.social". */
	handle: string;
	id: string;
	/** The network no longer takes the saved sign-in; link it again. */
	needsRelink: boolean;
	platform: SocialLinkPlatform;
	profileUrl: string;
	/** Picked for the member's last post, so picked for the next one too. */
	selected: boolean;
}

/**
 * Where a copy of a post stands. "unknown" is an attempt whose answer never
 * came: the copy may be there, so nothing sends it again by itself.
 */
export const CROSS_POST_STATUSES = [
	"queued",
	"sending",
	"sent",
	"failed",
	"unknown",
] as const;

export type CrossPostStatus = (typeof CROSS_POST_STATUSES)[number];

/** One copy of a post, on its way to a linked account or there already. */
export interface CrossPost {
	createdAt: string;
	handle: string;
	id: string;
	platform: SocialLinkPlatform;
	postId: string;
	/** Why it did not go, or why it waits; null when there is nothing to say. */
	reason: string | null;
	status: CrossPostStatus;
	/** The copy on the other network, once it is there. */
	url: string | null;
}

/** GET /api/social-links/me. */
export interface MySocialLinks {
	accounts: LinkedSocialAccount[];
	/** Whether the member's plan includes linking and sending. */
	allowed: boolean;
	/** The latest copies, newest first. */
	recent: CrossPost[];
}

/** DELETE /api/social-links/accounts/:id. */
export interface SocialUnlinkResult {
	links: MySocialLinks;
	/** Whether the network was told as well, so its token is dead there too. */
	revoked: boolean;
}

/** How a Mastodon link ended, in `?social=` of the account page. */
export const SOCIAL_LINK_OUTCOMES = [
	"linked",
	"denied",
	"expired",
	"failed",
	"limit",
	"plan",
] as const;

export type SocialLinkOutcome = (typeof SOCIAL_LINK_OUTCOMES)[number];
