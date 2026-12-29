import { serverSiteUrl } from "@updatenight/env/site";
import {
	MIN_SECRET_KEY_LENGTH,
	openSecret,
	sealSecret,
} from "../secret-box.ts";

/**
 * Linked accounts are off unless the switch is exactly "true" and the key
 * that seals the saved sign-ins is long enough. While off no route answers,
 * nothing is queued or sent, and the pages leave it out.
 */
export const SOCIAL_LINKS_ENV = "SOCIAL_LINKS_ENABLED";
export const SOCIAL_LINKS_KEY_ENV = "SOCIAL_LINKS_ENCRYPTION_KEY";

const PURPOSE = "social-link";

export interface SocialLinksConfig {
	encryptionKey: string;
	/**
	 * Where a Mastodon server sends the member back. The web host, because it
	 * holds the session cookie; it forwards /api to this server.
	 */
	redirectUri: string;
	siteUrl: string;
}

export function socialLinksConfig(
	source: Record<string, string | undefined> = process.env
): SocialLinksConfig | null {
	const encryptionKey = source[SOCIAL_LINKS_KEY_ENV]?.trim() ?? "";
	if (
		source[SOCIAL_LINKS_ENV]?.trim() !== "true" ||
		encryptionKey.length < MIN_SECRET_KEY_LENGTH
	) {
		return null;
	}
	const siteUrl = serverSiteUrl(source);
	return {
		encryptionKey,
		redirectUri: `${siteUrl}/api/social-links/mastodon/callback`,
		siteUrl,
	};
}

/** Seals a sign-in before it is stored. */
export function sealLink(value: object, config: SocialLinksConfig): string {
	return sealSecret(JSON.stringify(value), config.encryptionKey, PURPOSE);
}

/** Opens a stored sign-in; throws when the key was changed. */
export function openLink<T>(sealed: string, config: SocialLinksConfig): T {
	return JSON.parse(openSecret(sealed, config.encryptionKey, PURPOSE)) as T;
}
