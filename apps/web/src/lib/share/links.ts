import { cutText } from "../cut-text";
import { SITE_URL } from "../site";

/** The networks of the share menu, most used first. */
export const SHARE_NETWORKS = [
	"x",
	"linkedin",
	"reddit",
	"hackernews",
	"facebook",
	"bluesky",
	"threads",
	"whatsapp",
	"telegram",
	"email",
] as const;

export type ShareNetwork = (typeof SHARE_NETWORKS)[number];

/**
 * Where a visit came from, as `utm_source`: a network, the copied link, the
 * phone's own share sheet, a badge or an embed card.
 */
export type ShareSource = ShareNetwork | "copy" | "native" | "badge" | "embed";

/** What kind of page is shared. It becomes `utm_campaign`. */
export const SHARE_PAGE_KINDS = [
	"tool",
	"skill",
	"mcp",
	"library",
	"component",
	"publisher",
	"person",
	"project",
	"news",
	"list",
	"stack",
	"post",
] as const;

export type SharePageKind = (typeof SHARE_PAGE_KINDS)[number];

/** One share target with its finished URL. Same shape as the design's ShareLink. */
export interface ShareLink {
	href: string;
	network: ShareNetwork;
}

// A ref is a referral code or a badge marker. Anything else is dropped, so a
// stray value never ends up in a link someone posts.
const REF_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const TRAILING_SLASHES = /\/+$/;

export function isValidShareRef(ref: string | null | undefined): ref is string {
	return typeof ref === "string" && REF_PATTERN.test(ref);
}

/** A path or an address on this site as an absolute URL. */
export function absoluteUrl(
	pathOrUrl: string,
	base: string = SITE_URL
): string {
	return new URL(
		pathOrUrl,
		`${base.replace(TRAILING_SLASHES, "")}/`
	).toString();
}

/**
 * The address to share: the page with `utm_source`, `utm_medium` (share
 * unless given), `utm_campaign` (the page kind) and `ref` when there is a
 * valid one. Tracking parameters and a ref already on the page are replaced,
 * so a visitor who came through somebody else's link never passes that on.
 */
export function buildShareUrl(
	pageUrl: string,
	{
		source,
		campaign,
		ref,
		medium = "share",
		base = SITE_URL,
	}: {
		base?: string;
		campaign: string;
		medium?: string;
		ref?: string | null;
		source: string;
	}
): string {
	const url = new URL(absoluteUrl(pageUrl, base));
	for (const key of [...url.searchParams.keys()]) {
		if (key === "ref" || key.startsWith("utm_")) {
			url.searchParams.delete(key);
		}
	}
	url.searchParams.set("utm_source", source);
	url.searchParams.set("utm_medium", medium);
	url.searchParams.set("utm_campaign", campaign);
	if (isValidShareRef(ref)) {
		url.searchParams.set("ref", ref);
	}
	return url.toString();
}

/**
 * The share intent of one network for a finished share URL. `text` is the
 * prefilled post, `title` the page title (Reddit, Hacker News, email subject).
 * Every value is percent encoded, never put in as it is.
 */
export function shareIntentUrl(
	network: ShareNetwork,
	{ url, text, title }: { text: string; title: string; url: string }
): string {
	const e = encodeURIComponent;
	switch (network) {
		case "x":
			return `https://x.com/intent/tweet?text=${e(text)}&url=${e(url)}`;
		case "linkedin":
			return `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`;
		case "reddit":
			return `https://www.reddit.com/submit?url=${e(url)}&title=${e(title)}`;
		case "hackernews":
			return `https://news.ycombinator.com/submitlink?u=${e(url)}&t=${e(cutText(title, 80))}`;
		case "facebook":
			return `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`;
		case "bluesky":
			return `https://bsky.app/intent/compose?text=${e(`${text} ${url}`)}`;
		case "threads":
			return `https://www.threads.com/intent/post?text=${e(text)}&url=${e(url)}`;
		case "whatsapp":
			return `https://wa.me/?text=${e(`${text} ${url}`)}`;
		case "telegram":
			return `https://t.me/share/url?url=${e(url)}&text=${e(text)}`;
		case "email":
			return `mailto:?subject=${e(title)}&body=${e(`${text}\n\n${url}`)}`;
		default:
			return url;
	}
}

export interface ShareTarget {
	/** utm_campaign: the kind of page. */
	campaign: SharePageKind;
	/** The page path, such as `/tools/fernwright`, or an absolute address on this site. */
	path: string;
	ref?: string | null;
	/** The prefilled post text. */
	text: string;
	/** The page title, such as the tool's name. */
	title: string;
}

/** Every network's intent link, each with its own `utm_source`. */
export function buildShareLinks(
	target: ShareTarget,
	base: string = SITE_URL
): ShareLink[] {
	return SHARE_NETWORKS.map((network) => ({
		network,
		href: shareIntentUrl(network, {
			url: buildShareUrl(target.path, {
				source: network,
				campaign: target.campaign,
				ref: target.ref,
				base,
			}),
			text: target.text,
			title: target.title,
		}),
	}));
}

/** The address behind "Copy link" (`copy`) or the phone's share sheet (`native`). */
export function buildDirectShareUrl(
	target: Pick<ShareTarget, "campaign" | "path" | "ref">,
	source: "copy" | "native",
	base: string = SITE_URL
): string {
	return buildShareUrl(target.path, {
		source,
		campaign: target.campaign,
		ref: target.ref,
		base,
	});
}
