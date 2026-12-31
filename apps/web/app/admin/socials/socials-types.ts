// What the admin Socials page shows (#139), read from GET /api/admin/socials.
// The API answers with Treg's connection state, the accounts set up here and
// the last posts. Everything is checked here so a field the API leaves out
// shows as empty instead of breaking the page.

export const DEFAULT_TREG_URL = "https://treg.to";

export const SOCIAL_PLATFORMS = [
	"x",
	"linkedin",
	"facebook",
	"instagram",
	"postiz",
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export interface SocialPlatformInfo {
	defaultMaxLength: number;
	label: string;
	/** Instagram only posts with a picture. */
	needsImage: boolean;
	/** Whether a post needs the page, author or integration id below. */
	needsTarget: boolean;
	targetHint: string;
	targetLabel: string;
}

export const PLATFORM_INFO: Record<SocialPlatform, SocialPlatformInfo> = {
	x: {
		label: "X",
		defaultMaxLength: 280,
		needsImage: false,
		needsTarget: false,
		targetLabel: "Account handle",
		targetHint: "Optional. Used for the link to each post.",
	},
	linkedin: {
		label: "LinkedIn",
		defaultMaxLength: 3000,
		needsImage: false,
		needsTarget: true,
		targetLabel: "Author URN",
		targetHint: "urn:li:person:… or urn:li:organization:…",
	},
	facebook: {
		label: "Facebook Page",
		defaultMaxLength: 2000,
		needsImage: false,
		needsTarget: true,
		targetLabel: "Page ID",
		targetHint: "The number in the Page's About section.",
	},
	instagram: {
		label: "Instagram",
		defaultMaxLength: 2200,
		needsImage: true,
		needsTarget: true,
		targetLabel: "Instagram business account ID",
		targetHint: "Posts need a public image link.",
	},
	postiz: {
		label: "Postiz",
		defaultMaxLength: 1000,
		needsImage: false,
		needsTarget: true,
		targetLabel: "Postiz integration ID",
		targetHint: "From the integration's settings in Postiz.",
	},
};

export function isSocialPlatform(value: unknown): value is SocialPlatform {
	return (
		typeof value === "string" &&
		(SOCIAL_PLATFORMS as readonly string[]).includes(value)
	);
}

export interface TregTeam {
	name: string;
	slug: string;
}

/** An account linked on Treg (an OAuth grant). */
export interface TregLink {
	id: number;
	name: string;
	provider: string;
	resourceName: string | null;
	status: string;
}

/** An account Update Night posts to, set up on this page. */
export interface SocialAccount {
	defaultSuffix: string;
	enabled: boolean;
	handle: string;
	id: string;
	label: string;
	maxLength: number;
	platform: SocialPlatform;
	resourceRef: string;
	tregConnectionId: number | null;
}

export interface SocialPostResult {
	accountId: string;
	error: string | null;
	externalUrl: string | null;
	label: string;
	platform: SocialPlatform;
	status: "failed" | "sent";
}

export interface SocialPost {
	createdAt: string;
	id: string;
	linkUrl: string | null;
	results: SocialPostResult[];
	text: string;
}

export interface SocialsStatus {
	accountEmail: string | null;
	accounts: SocialAccount[];
	/** The Treg site the sign-in belongs to. */
	baseUrl: string;
	connected: boolean;
	connectedAt: string | null;
	links: TregLink[];
	linksError: string | null;
	posts: SocialPost[];
	teamName: string | null;
	teamSlug: string | null;
	teams: TregTeam[];
	tokenHint: string | null;
	/** Where the Treg sign-in comes from: saved here, the server's settings, or none. */
	tokenSource: "db" | "env" | "none";
}

export type SocialsLoad =
	| { state: "error" }
	| { state: "off" }
	| { state: "ready"; status: SocialsStatus };

export interface SocialsResult {
	error?: string;
	ok: boolean;
}

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

function list(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value) ? value.map(record) : [];
}

function toAccount(raw: Record<string, unknown>): SocialAccount | null {
	const id = text(raw.id);
	if (!(id && isSocialPlatform(raw.platform))) {
		return null;
	}
	return {
		id,
		platform: raw.platform,
		label: text(raw.label) ?? PLATFORM_INFO[raw.platform].label,
		handle: text(raw.handle) ?? "",
		resourceRef: text(raw.resourceRef) ?? "",
		tregConnectionId:
			typeof raw.tregConnectionId === "number" ? raw.tregConnectionId : null,
		enabled: raw.enabled !== false,
		defaultSuffix: text(raw.defaultSuffix) ?? "",
		maxLength:
			typeof raw.maxLength === "number"
				? raw.maxLength
				: PLATFORM_INFO[raw.platform].defaultMaxLength,
	};
}

function toResult(raw: Record<string, unknown>): SocialPostResult | null {
	const accountId = text(raw.accountId);
	if (!(accountId && isSocialPlatform(raw.platform))) {
		return null;
	}
	return {
		accountId,
		platform: raw.platform,
		label: text(raw.label) ?? PLATFORM_INFO[raw.platform].label,
		status: raw.status === "sent" ? "sent" : "failed",
		error: text(raw.error),
		externalUrl: text(raw.externalUrl)?.startsWith("https://")
			? (raw.externalUrl as string)
			: null,
	};
}

export function toSocialPost(raw: unknown): SocialPost | null {
	const item = record(raw);
	const id = text(item.id);
	if (!id) {
		return null;
	}
	return {
		id,
		text: text(item.text) ?? "",
		linkUrl: text(item.linkUrl),
		createdAt: text(item.createdAt) ?? "",
		results: list(item.results)
			.map(toResult)
			.filter((result): result is SocialPostResult => result !== null),
	};
}

/** The API's answer as the page uses it; null when it is not that answer. */
export function toSocialsStatus(body: unknown): SocialsStatus | null {
	const raw = record(body);
	if (typeof raw.connected !== "boolean" || !Array.isArray(raw.accounts)) {
		return null;
	}
	const source = raw.tokenSource;
	const baseUrl = text(raw.baseUrl);
	return {
		baseUrl: baseUrl?.startsWith("https://") ? baseUrl : DEFAULT_TREG_URL,
		connected: raw.connected,
		tokenSource: source === "db" || source === "env" ? source : "none",
		tokenHint: text(raw.tokenHint),
		accountEmail: text(raw.accountEmail),
		connectedAt: text(raw.connectedAt),
		teamSlug: text(raw.orgSlug),
		teamName: text(raw.orgName),
		teams: list(raw.orgs).flatMap((team) => {
			const slug = text(team.slug);
			return slug ? [{ slug, name: text(team.name) ?? slug }] : [];
		}),
		links: list(raw.connections).flatMap((link) =>
			typeof link.id === "number"
				? [
						{
							id: link.id,
							name: text(link.name) ?? "",
							provider: text(link.provider) ?? "",
							resourceName: text(link.resourceName),
							status: text(link.status) ?? "",
						},
					]
				: []
		),
		linksError: text(raw.connectionsError),
		accounts: list(raw.accounts)
			.map(toAccount)
			.filter((account): account is SocialAccount => account !== null),
		posts: list(raw.dispatches)
			.map(toSocialPost)
			.filter((post): post is SocialPost => post !== null),
	};
}

/** The Treg links an account of this platform can post through. */
export function linksFor(
	links: readonly TregLink[],
	platform: SocialPlatform
): TregLink[] {
	return links.filter((link) => link.provider === platform);
}

/**
 * What a page says when no usable answer came back for a post: it may be out,
 * and a second try would then post it twice.
 */
export const POST_UNKNOWN =
	"No answer came back, so the post may be out. Look at the accounts before you post again.";

/**
 * The accounts that stay chosen after a post: all but the ones that have it,
 * so a second try does not post to them twice.
 */
export function stillToPost(
	chosen: ReadonlySet<string>,
	results: readonly SocialPostResult[]
): Set<string> {
	const sent = new Set(
		results
			.filter((result) => result.status === "sent")
			.map((result) => result.accountId)
	);
	return new Set([...chosen].filter((id) => !sent.has(id)));
}

/** The shortest length limit of the chosen accounts, or null for none. */
export function shortestLimit(
	accounts: readonly SocialAccount[],
	chosen: ReadonlySet<string>
): number | null {
	let shortest: number | null = null;
	for (const account of accounts) {
		if (chosen.has(account.id) && account.enabled) {
			shortest =
				shortest === null
					? account.maxLength
					: Math.min(shortest, account.maxLength);
		}
	}
	return shortest;
}
