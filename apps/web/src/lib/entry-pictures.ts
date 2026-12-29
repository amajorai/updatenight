import {
	type GithubRepoRef,
	githubRepoFromImage,
	isGithubCardCopy,
} from "@updatenight/ui/components/entry-card-media";
import { type DiscoveryEntry, entryFeedPicture } from "@/src/lib/catalog-entry";

/**
 * The repository of a picture that is GitHub's generated preview card, or our
 * stored copy of it. The card has the owner's avatar in it, next to the logo
 * we already show, so the repo tile (RepoTile) is drawn in its place.
 * Undefined for every other picture.
 */
export function githubCardRepo(
	src: string,
	github: DiscoveryEntry["github"]
): GithubRepoRef | undefined {
	return (
		githubRepoFromImage(src) ??
		(isGithubCardCopy(src) ? github?.repo : undefined)
	);
}

/** At most this many pictures of a catalog entry on its feed row. */
export const ENTRY_PICTURES_MAX = 4;

/**
 * The pictures a catalog entry shows on its feed row. With 2 or more real
 * pictures in its gallery (our own stored copies: screenshot, og picture,
 * README pictures) it shows them in that order; otherwise its one feed
 * picture (entryFeedPicture, which falls back to GitHub's card when the
 * entry has nothing else), or none. GitHub's generated preview cards and our
 * copies of them never count toward the gallery, and repeats are left out, so
 * an older entry that holds both our copy and the original address of one
 * picture does not show it twice.
 */
export function entryPictures(
	entry: Pick<DiscoveryEntry, "ogImage" | "screenshots">
): string[] {
	const seen = new Set<string>();
	const gallery = (entry.screenshots ?? []).filter((src) => {
		if (
			!src ||
			seen.has(src) ||
			githubRepoFromImage(src) ||
			isGithubCardCopy(src)
		) {
			return false;
		}
		seen.add(src);
		return true;
	});
	if (gallery.length > 1) {
		return gallery.slice(0, ENTRY_PICTURES_MAX);
	}
	const one = entryFeedPicture(entry);
	return one ? [one] : [];
}
