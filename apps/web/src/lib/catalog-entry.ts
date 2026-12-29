import type {
	CatalogEntryKind,
	ComponentPreview,
	PricingTier,
} from "@updatenight/types";
import type { NewsMedia } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { resolveEntryHref } from "@updatenight/ui/components/entry-card";
import {
	type GithubRepoRef,
	githubRepoFromImage,
	isGithubCardCopy,
} from "@updatenight/ui/components/entry-card-media";
import {
	MAX_CART_ITEM_LOGO_LENGTH,
	type NewCatalogCartItem,
} from "@/src/lib/catalog-cart";

/** A photo of one component's live demo, on the colour around it. */
export interface LibraryPreviewShot {
	background: string;
	name: string;
	url: string;
}

/** The maker of an entry, as the list API embeds it on each item. */
export interface EntryMaker {
	logo?: string;
	name: string;
	slug: string;
	verified?: boolean;
}

/**
 * The maker of an API list item, or null when it has none. Only the fields a
 * card shows are kept, and a maker without a name or slug is no maker, so a
 * card never links to an empty profile address.
 */
export function entryMaker(item: {
	brand?: Partial<EntryMaker> | null;
}): EntryMaker | null {
	const brand = item.brand;
	if (!(brand?.name && brand.slug)) {
		return null;
	}
	return {
		name: brand.name,
		slug: brand.slug,
		...(brand.logo ? { logo: brand.logo } : {}),
		...(brand.verified ? { verified: true } : {}),
	};
}

/** An entry's GitHub repository and its star count, when read. */
export interface EntryGithub {
	repo: GithubRepoRef;
	stars?: number;
}

const GITHUB_REPO_URL_RE =
	/^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i;

/**
 * The GitHub repository of an API item (from its repoUrl) with its star
 * count, or undefined for an entry without a GitHub repository.
 */
export function entryGithub(raw: object): EntryGithub | undefined {
	// Read from any API item shape: the list, search and saves answers all
	// carry `repoUrl` and `github.stars`, but their local types name only what
	// each page used before.
	const item = raw as {
		github?: { stars?: unknown } | null;
		repoUrl?: unknown;
	};
	const repoUrl = typeof item.repoUrl === "string" ? item.repoUrl.trim() : "";
	const match = GITHUB_REPO_URL_RE.exec(repoUrl);
	const owner = match?.[1];
	const repo = match?.[2];
	if (!(owner && repo)) {
		return;
	}
	const stars = item.github?.stars;
	return {
		repo: { owner, repo },
		...(typeof stars === "number" && Number.isFinite(stars) && stars >= 0
			? { stars }
			: {}),
	};
}

/**
 * The entry's own logo from any API item shape (list, search, saves), or
 * undefined when it has none. Only an https address is kept.
 */
export function entryOwnLogo(raw: object): string | undefined {
	const logo = (raw as { logo?: unknown }).logo;
	const trimmed = typeof logo === "string" ? logo.trim() : "";
	return trimmed.startsWith("https://") ? trimmed : undefined;
}

/** The shape every catalog listing maps API entries into before rendering cards. */
export interface DiscoveryEntry {
	_id: string;
	brand?: EntryMaker | null;
	categories: string[];
	/**
	 * When it last changed (ISO date): the last push to its GitHub repository,
	 * or for a single component the day the sync last saw it appear or change.
	 */
	changedAt?: string;
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	featured: boolean;
	/** Its GitHub repository and star count, for an entry with one. */
	github?: EntryGithub;
	// Overrides the default link target (publishers).
	href?: string;
	kind: CatalogEntryKind;
	/** A library's component photos (list API `previewShots`); shown instead of its share image. */
	libraryShots?: LibraryPreviewShot[];
	/** The entry's own logo, drawn when its maker has none. */
	logo?: string;
	/** Every picture and video of its website and README, for the feed row. */
	media?: NewsMedia[];
	name: string;
	/** A publisher's published news stories, shown on its card when any. */
	newsCount?: number;
	ogImage?: string;
	/** "curated" when a person picked it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	pricing: PricingTier;
	screenshots?: string[];
	/** When the community shared the entry (ISO date). */
	sharedAt?: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
	// When set, the card renders as a publisher (logo, no save, no pricing).
	variant?: "publisher";
	verified?: boolean;
}

/** Link target for a card: the explicit `href`, else the entry's own page. */
export function entryHref(
	entry: Pick<
		DiscoveryEntry,
		"href" | "kind" | "slug" | "componentLibrarySlug" | "componentSlug"
	>
): string {
	if (entry.href) {
		return entry.href;
	}
	return resolveEntryHref(entry);
}

/**
 * The picture an entry leads with in the feed: its share image, else its
 * first screenshot. A picture of the entry itself comes before GitHub's
 * generated preview card (or our stored copy of it); the card is shown only
 * when the entry has nothing else, so that every row that has any picture
 * shows one. The row then draws the repo tile in its place, as the directory
 * does (see githubCardRepo).
 */
export function entryFeedPicture(
	entry: Pick<DiscoveryEntry, "ogImage" | "screenshots">
): string | undefined {
	const pictures = [entry.ogImage, ...(entry.screenshots ?? [])].filter(
		(src): src is string => Boolean(src)
	);
	return (
		pictures.find(
			(src) => !(githubRepoFromImage(src) || isGithubCardCopy(src))
		) ?? pictures[0]
	);
}

/** The Stack item for an entry card. */
export function cartItemForEntry(entry: DiscoveryEntry): NewCatalogCartItem {
	return {
		href: entryHref(entry),
		id: `${entry.kind}:${entry._id}`,
		kind: entry.kind,
		...(cartLogo(entry) ? { logo: cartLogo(entry) } : {}),
		name: entry.name,
		tagline: entry.tagline,
	};
}

/** The picture a stack row shows for an entry: its maker's logo, else its own. */
function cartLogo(entry: DiscoveryEntry): string | undefined {
	const logo = entry.brand?.logo || entry.logo;
	return logo && logo.length <= MAX_CART_ITEM_LOGO_LENGTH ? logo : undefined;
}

/** True for a component entry that has its own page (and a live preview). */
export function isComponentPage(
	entry: DiscoveryEntry
): entry is DiscoveryEntry & {
	kind: "component";
	componentLibrarySlug: string;
	componentSlug: string;
} {
	return (
		entry.kind === "component" &&
		Boolean(entry.componentLibrarySlug && entry.componentSlug)
	);
}
