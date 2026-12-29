import {
	CROSS_POST_STATUSES,
	type CrossPost,
	type CrossPostStatus,
	type LinkedSocialAccount,
	type MySocialLinks,
	SOCIAL_LINK_OUTCOMES,
	SOCIAL_LINK_PLATFORMS,
	type SocialLinkOutcome,
	type SocialLinkPlatform,
	type SocialUnlinkResult,
} from "@updatenight/types/social-links";
import { apiBase } from "./api-base";
import { isRecord } from "./is-record";

/**
 * The browser client of /api/social-links: a member's linked Bluesky and
 * Mastodon accounts and the copies of their posts that went there. Calls
 * answer the server's words for a problem instead of throwing.
 */

const READ_TIMEOUT_MS = 15_000;
// Linking waits for the other network, which may take its time.
const LINK_TIMEOUT_MS = 60_000;
const NO_ANSWER = "That did not work. Please try again.";

function isPlatform(value: unknown): value is SocialLinkPlatform {
	return SOCIAL_LINK_PLATFORMS.some((platform) => platform === value);
}

function isStatus(value: unknown): value is CrossPostStatus {
	return CROSS_POST_STATUSES.some((status) => status === value);
}

function httpsAddress(value: unknown): string | null {
	return typeof value === "string" && value.startsWith("https://")
		? value
		: null;
}

function readAccount(value: unknown): LinkedSocialAccount | null {
	if (!isRecord(value)) {
		return null;
	}
	const { handle, id, platform } = value;
	const profileUrl = httpsAddress(value.profileUrl);
	if (
		typeof handle !== "string" ||
		typeof id !== "string" ||
		!isPlatform(platform) ||
		!profileUrl
	) {
		return null;
	}
	return {
		handle,
		id,
		needsRelink: value.needsRelink === true,
		platform,
		profileUrl,
		selected: value.selected === true,
	};
}

function readCopy(value: unknown): CrossPost | null {
	if (!isRecord(value)) {
		return null;
	}
	const { createdAt, handle, id, platform, postId, status } = value;
	if (
		typeof createdAt !== "string" ||
		typeof handle !== "string" ||
		typeof id !== "string" ||
		typeof postId !== "string" ||
		!isPlatform(platform) ||
		!isStatus(status)
	) {
		return null;
	}
	return {
		createdAt,
		handle,
		id,
		platform,
		postId,
		reason: typeof value.reason === "string" ? value.reason : null,
		status,
		url: httpsAddress(value.url),
	};
}

/** Reads GET /api/social-links/me; null when it is not in its shape. */
export function readMySocialLinks(value: unknown): MySocialLinks | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.accounts) &&
			Array.isArray(value.recent) &&
			typeof value.allowed === "boolean"
		)
	) {
		return null;
	}
	return {
		accounts: value.accounts
			.map(readAccount)
			.filter((account) => account !== null),
		allowed: value.allowed,
		recent: value.recent.map(readCopy).filter((copy) => copy !== null),
	};
}

/** The end of a Mastodon link in `?social=`, or null. */
export function readLinkOutcome(search: string): SocialLinkOutcome | null {
	const value = new URLSearchParams(search).get("social");
	return SOCIAL_LINK_OUTCOMES.find((outcome) => outcome === value) ?? null;
}

/**
 * GET /api/social-links/me. "off" while the server has linked accounts off
 * (it answers 404 then), null when the read failed.
 */
export async function loadMySocialLinks(): Promise<
	MySocialLinks | "off" | null
> {
	try {
		const response = await fetch(`${apiBase()}/api/social-links/me`, {
			cache: "no-store",
			credentials: "include",
			signal: AbortSignal.timeout(READ_TIMEOUT_MS),
		});
		if (response.status === 404) {
			return "off";
		}
		return response.ok ? readMySocialLinks(await response.json()) : null;
	} catch {
		return null;
	}
}

/** What a change came to: its answer, or the words to show. */
export type LinkCall<T> = { error: string } | { value: T };

async function call<T>(
	path: string,
	method: "DELETE" | "POST",
	read: (answer: unknown) => T | null,
	body?: unknown
): Promise<LinkCall<T>> {
	try {
		const response = await fetch(`${apiBase()}/api/social-links${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "include",
			headers:
				body === undefined ? undefined : { "Content-Type": "application/json" },
			method,
			signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
		});
		const answer: unknown = await response.json();
		if (response.ok) {
			const value = read(answer);
			return value === null ? { error: NO_ANSWER } : { value };
		}
		return {
			error:
				isRecord(answer) && typeof answer.error === "string"
					? answer.error
					: NO_ANSWER,
		};
	} catch {
		return { error: NO_ANSWER };
	}
}

export function linkBluesky(
	identifier: string,
	appPassword: string
): Promise<LinkCall<MySocialLinks>> {
	return call("/bluesky", "POST", readMySocialLinks, {
		appPassword,
		identifier,
	});
}

/** Answers the page of the member's server where they allow the link. */
export function startMastodonLink(server: string): Promise<LinkCall<string>> {
	return call(
		"/mastodon/start",
		"POST",
		(answer) => (isRecord(answer) ? httpsAddress(answer.url) : null),
		{ server }
	);
}

export function unlinkSocialAccount(
	id: string
): Promise<LinkCall<SocialUnlinkResult>> {
	return call(`/accounts/${encodeURIComponent(id)}`, "DELETE", (answer) => {
		const links = isRecord(answer) ? readMySocialLinks(answer.links) : null;
		return links && isRecord(answer)
			? { links, revoked: answer.revoked === true }
			: null;
	});
}

/** Sends a failed copy again, or one nobody knows the end of. */
export function retryCopy(id: string): Promise<LinkCall<MySocialLinks>> {
	return call(
		`/copies/${encodeURIComponent(id)}/retry`,
		"POST",
		readMySocialLinks
	);
}

/** The member looked, and the copy is there. */
export function markCopySent(id: string): Promise<LinkCall<MySocialLinks>> {
	return call(
		`/copies/${encodeURIComponent(id)}/sent`,
		"POST",
		readMySocialLinks
	);
}
