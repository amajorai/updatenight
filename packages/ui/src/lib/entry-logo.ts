/**
 * Where the small logo of an entry comes from, in one order everywhere:
 * its maker's logo, then the entry's own logo, then the avatar of the owner
 * of its GitHub repository. Undefined when it has none of them, and the
 * caller draws the letter tile.
 */

export function githubAvatarUrl(owner: string, size = 160): string {
	return `https://github.com/${encodeURIComponent(owner)}.png?size=${size}`;
}

const GITHUB_AVATAR = /^https:\/\/github\.com\/[^/?#]+\.png$/;

/**
 * A stored GitHub avatar without a size is the full picture (460 px, often
 * over 100 KB). Asked for at 160 px it stays sharp in every logo tile. Any
 * other address is returned as it is.
 */
export function smallLogo(src: string): string {
	return GITHUB_AVATAR.test(src) ? `${src}?size=160` : src;
}

/** A logo address worth drawing: a non-blank string, else undefined. */
function present(value: string | null | undefined): string | undefined {
	const trimmed = typeof value === "string" ? value.trim() : "";
	return trimmed === "" ? undefined : trimmed;
}

export interface EntryLogoSources {
	/** The logo of the entry's maker (its brand). */
	brandLogo?: string | null;
	/** The entry's own logo. */
	entryLogo?: string | null;
	/** The owner of the entry's GitHub repository. */
	githubOwner?: string | null;
}

/** The logo to draw for an entry, or undefined for the letter tile. */
export function entryLogoSrc(
	{ brandLogo, entryLogo, githubOwner }: EntryLogoSources,
	avatarSize = 64
): string | undefined {
	const logo = present(brandLogo) ?? present(entryLogo);
	if (logo) {
		return smallLogo(logo);
	}
	const owner = present(githubOwner);
	return owner ? githubAvatarUrl(owner, avatarSize) : undefined;
}
