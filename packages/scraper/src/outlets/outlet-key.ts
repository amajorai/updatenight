/**
 * Which outlet a news story comes from, read from its address. Pure
 * functions: no network, no database.
 *
 * A site is its host ("techcrunch.com"). On a platform where everyone posts
 * under one host, the outlet is the account ("x.com/openai",
 * "github.com/vercel", "youtube.com/@openai"). The key is the identity of an
 * outlet: one publisher profile per key. An address on a platform that does
 * not name its account ("x.com/i/status/1", a YouTube video) names no
 * outlet here: filing it under the platform would hand someone else's story
 * to the platform's own profile.
 */
import { canonicalizeUrl } from "../bulk/canonical-url.ts";
import {
	GIST_PAGES,
	GITHUB_PAGES,
	GITHUB_PAGES_HOST,
	HUGGINGFACE_OWNER_PREFIXES,
	HUGGINGFACE_PAGES,
	HUGGINGFACE_SELF,
	INSTAGRAM_PAGES,
	isSharedHost,
	MEDIUM_PAGES,
	NO_OUTLET_HOSTS,
	SHARED_HOSTS,
	STANDALONE_HOSTS,
	SUFFIX_LABELS,
	X_PAGES,
} from "./outlet-hosts.ts";
import { nameFitsHandle } from "./outlet-name.ts";
import type { Publisher } from "./publisher-index.ts";

export type OutletPlatform =
	| "site"
	| "x"
	| "youtube"
	| "github"
	| "huggingface"
	| "linkedin"
	| "reddit"
	| "medium"
	| "bluesky"
	| "threads"
	| "substack"
	| "instagram"
	| "tiktok";

export interface OutletRef {
	/** The account as its address writes it ("OpenAI"); unset for a site. */
	account?: string;
	/** The host of a site, or of the platform an account is on. */
	host: string;
	key: string;
	platform: OutletPlatform;
	/** The address of the outlet itself; unset when the story does not give it. */
	website?: string;
}

const X_HANDLE_RE = /^[a-z0-9_]{1,15}$/i;
const ACCOUNT_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/i;
const YOUTUBE_CHANNEL_ID_RE = /^UC[\w-]{20,}$/;
/** The id of a gist: 20 or 32 hex digits, never a GitHub handle in practice. */
const GIST_ID_RE = /^[0-9a-f]{20,}$/i;
const LINKEDIN_POST_OWNER_RE = /^([a-z0-9-]+?)_/i;
const SUBSTACK_HOST_RE = /^([a-z0-9-]+)\.substack\.com$/;
const PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
/** A website path that only picks a language ("/en", "/en-gb"). */
const LOCALE_PATH_RE = /^\/[a-z]{2}(-[a-z]{2})?$/i;
const TRAILING_SLASHES_RE = /\/+$/;

function site(host: string): OutletRef {
	return { host, key: host, platform: "site", website: `https://${host}` };
}

function account(
	platform: OutletPlatform,
	host: string,
	path: string,
	name: string,
	website = true
): OutletRef {
	return {
		account: name,
		host,
		key: `${host}/${path}`.toLowerCase(),
		platform,
		...(website ? { website: `https://${host}/${path}` } : {}),
	};
}

/** An account whose handle is checked first; null when it is not one. */
function checkedAccount(
	platform: OutletPlatform,
	host: string,
	prefix: string,
	handle: string
): OutletRef | null {
	return ACCOUNT_RE.test(handle)
		? account(platform, host, `${prefix}${handle}`, handle)
		: null;
}

function xOutlet(first: string): OutletRef | null {
	return X_HANDLE_RE.test(first) && !X_PAGES.has(first.toLowerCase())
		? account("x", "x.com", first, first)
		: null;
}

function youtubeOutlet(segments: string[]): OutletRef | null {
	const [first = "", second = ""] = segments;
	if (first.startsWith("@")) {
		const handle = first.slice(1);
		return ACCOUNT_RE.test(handle)
			? account("youtube", "youtube.com", first, handle)
			: null;
	}
	if (first === "channel" && YOUTUBE_CHANNEL_ID_RE.test(second)) {
		// A channel id is case sensitive, so the key keeps its letters.
		return {
			account: second,
			host: "youtube.com",
			key: `youtube.com/channel/${second}`,
			platform: "youtube",
			website: `https://youtube.com/channel/${second}`,
		};
	}
	if (first === "c" || first === "user") {
		return checkedAccount("youtube", "youtube.com", `${first}/`, second);
	}
	// A video address does not name its channel: lookUpOutlet() asks YouTube.
	return null;
}

function githubOutlet(segments: string[]): OutletRef {
	const [first = "", second = ""] = segments;
	const owner = first === "orgs" ? second : first;
	if (ACCOUNT_RE.test(owner) && !GITHUB_PAGES.has(owner.toLowerCase())) {
		return account("github", "github.com", owner, owner);
	}
	// GitHub's own pages ("github.com/features/copilot") are GitHub's stories.
	return site("github.com");
}

/**
 * "gist.github.com/<owner>/<id>" and "gist.github.com/<owner>" name the
 * owner; "gist.github.com/<id>" names none, and its id is no account. The
 * gist site's own pages ("gist.github.com/discover") list other people's
 * gists, so they name none either.
 */
function gistOutlet(first: string, second: string): OutletRef | null {
	if (
		(!second && GIST_ID_RE.test(first)) ||
		GIST_PAGES.has(first.toLowerCase())
	) {
		return null;
	}
	return checkedAccount("github", "github.com", "", first);
}

function huggingfaceOutlet(segments: string[]): OutletRef {
	const [first = "", second = "", third = ""] = segments;
	let owner = first;
	if (first === "blog") {
		// "blog/<owner>/<post>" is an account's post; "blog/<post>" is Hugging Face's.
		owner = third ? second : "";
	} else if (HUGGINGFACE_OWNER_PREFIXES.has(first)) {
		owner = second;
	} else if (HUGGINGFACE_PAGES.has(first)) {
		owner = "";
	}
	if (owner.toLowerCase() === HUGGINGFACE_SELF) {
		return site("huggingface.co");
	}
	return (
		checkedAccount("huggingface", "huggingface.co", "", owner) ??
		site("huggingface.co")
	);
}

function linkedinOutlet(segments: string[]): OutletRef | null {
	const [first = "", second = ""] = segments;
	if (first === "in" || first === "company") {
		return checkedAccount("linkedin", "linkedin.com", `${first}/`, second);
	}
	const owner =
		first === "posts" ? LINKEDIN_POST_OWNER_RE.exec(second)?.[1] : undefined;
	// A post does not say whether its owner is a person or a company page, so
	// its outlet has no address of its own.
	return owner
		? account("linkedin", "linkedin.com", owner, owner, false)
		: null;
}

function redditOutlet(segments: string[]): OutletRef | null {
	const [first = "", second = ""] = segments;
	if (first === "r" && ACCOUNT_RE.test(second)) {
		return account("reddit", "reddit.com", `r/${second}`, `r/${second}`);
	}
	if ((first === "user" || first === "u") && ACCOUNT_RE.test(second)) {
		return account("reddit", "reddit.com", `user/${second}`, `u/${second}`);
	}
	return null;
}

function mediumOutlet(first: string): OutletRef | null {
	const name = first.startsWith("@") ? first.slice(1) : first;
	if (ACCOUNT_RE.test(name) && !MEDIUM_PAGES.has(name.toLowerCase())) {
		return account("medium", "medium.com", first, name);
	}
	return null;
}

function instagramOutlet(first: string): OutletRef | null {
	return INSTAGRAM_PAGES.has(first.toLowerCase())
		? null
		: checkedAccount("instagram", "instagram.com", "", first);
}

/** An account written "host/@handle" (Threads, TikTok); null for anything else. */
function atAccount(
	platform: OutletPlatform,
	host: string,
	first: string
): OutletRef | null {
	return first.startsWith("@")
		? checkedAccount(platform, host, "@", first.slice(1))
		: null;
}

function substackOutlet(host: string, segments: string[]): OutletRef | null {
	const [first = "", second = ""] = segments;
	// "open.substack.com/pub/name/p/..." is the share link of name.substack.com.
	if (host === "open.substack.com") {
		return first === "pub" && ACCOUNT_RE.test(second)
			? site(`${second.toLowerCase()}.substack.com`)
			: null;
	}
	if (host === "substack.com") {
		return first.startsWith("@")
			? checkedAccount("substack", "substack.com", "@", first.slice(1))
			: null;
	}
	return SUBSTACK_HOST_RE.test(host) ? site(host) : null;
}

function pathSegments(url: string): string[] {
	try {
		return new URL(url.trim()).pathname.split("/").filter(Boolean);
	} catch {
		return [];
	}
}

/**
 * The host an address is on after canonical cleanup ("youtu.be" is
 * "youtube.com"), or null for no http(s) address.
 */
export function canonicalHost(url: string): string | null {
	const canonical = canonicalizeUrl(url);
	return canonical ? new URL(canonical).hostname : null;
}

/** The outlet a story at `url` comes from, or null when its address names none. */
export function outletOf(url: string): OutletRef | null {
	const host = canonicalHost(url);
	if (!host) {
		return null;
	}
	// The key folds case; the name of an account keeps the letters of the
	// address as it was shared, which the canonical form lowers on GitHub.
	const segments = pathSegments(url);
	const [first = "", second = ""] = segments;
	if (NO_OUTLET_HOSTS.has(host)) {
		return null;
	}
	switch (host) {
		case "x.com":
			return xOutlet(first);
		case "youtube.com":
			return youtubeOutlet(segments);
		case "github.com":
			return githubOutlet(segments);
		case "gist.github.com":
			return gistOutlet(first, second);
		case "raw.githubusercontent.com":
			return checkedAccount("github", "github.com", "", first);
		case "huggingface.co":
			return huggingfaceOutlet(segments);
		case "linkedin.com":
			return linkedinOutlet(segments);
		case "reddit.com":
		case "old.reddit.com":
			return redditOutlet(segments);
		case "medium.com":
			return mediumOutlet(first);
		case "bsky.app":
			return first === "profile"
				? checkedAccount("bluesky", "bsky.app", "profile/", second)
				: null;
		case "threads.net":
		case "threads.com":
			return atAccount("threads", "threads.net", first);
		case "tiktok.com":
			return atAccount("tiktok", "tiktok.com", first);
		case "instagram.com":
			return instagramOutlet(first);
		default:
			return host === "substack.com" || host.endsWith(".substack.com")
				? substackOutlet(host, segments)
				: site(host);
	}
}

/**
 * The keys a story may be filed under, nearest first: its own, then for a
 * site the sites above it ("blog.cloudflare.com", then "cloudflare.com").
 * An account, a site on a shared host and Hacker News stand alone.
 */
export function outletMatchKeys(ref: OutletRef): string[] {
	if (ref.platform !== "site") {
		return [ref.key];
	}
	const keys = [ref.host];
	if (STANDALONE_HOSTS.has(ref.host) || isSharedHost(ref.host)) {
		return keys;
	}
	const labels = ref.host.split(".");
	for (let from = 1; labels.length - from >= 2; from++) {
		const rest = labels.slice(from);
		const isSuffix =
			rest.length === 2 &&
			SUFFIX_LABELS.has(rest[0] ?? "") &&
			(rest[1] ?? "").length === 2;
		if (isSuffix || SHARED_HOSTS.includes(rest.join("."))) {
			break;
		}
		keys.push(rest.join("."));
	}
	return keys;
}

/**
 * The outlet a publisher's own website names, or null when it names none.
 * A website deeper in a site than a language page ("microsoft.com/research",
 * "apps.apple.com/app/x") is a part of that site, not its owner, so it does
 * not take the site's stories.
 */
export function outletOfWebsite(website: string | undefined): OutletRef | null {
	const value = website?.trim();
	if (!value) {
		return null;
	}
	const address = PROTOCOL_RE.test(value) ? value : `https://${value}`;
	const ref = outletOf(address);
	if (ref?.platform !== "site") {
		return ref;
	}
	const path = new URL(canonicalizeUrl(address) ?? address).pathname.replace(
		TRAILING_SLASHES_RE,
		""
	);
	return !path || LOCALE_PATH_RE.test(path) ? ref : null;
}

const GITHUB_AVATAR_RE = /^https?:\/\/github\.com\/([^/]+)\.png$/i;

/**
 * What the key rules read of a stored publisher: four fields of Publisher,
 * each of which may be missing or null on a row read from the database.
 */
export type PublisherIdentity = {
	[Field in "logo" | "name" | "slug" | "website"]?: Publisher[Field] | null;
};

/**
 * The key of the GitHub owner whose avatar is a publisher's logo, or
 * undefined. A publisher the AI made for a repository carries its owner's
 * avatar, so this says whose repository it came in with, not who it is.
 */
export function avatarKey(publisher: PublisherIdentity): string | undefined {
	return avatarOwner(publisher)?.key;
}

function avatarOwner(publisher: PublisherIdentity): OutletRef | null {
	const owner = GITHUB_AVATAR_RE.exec(publisher.logo ?? "")?.[1];
	const ref = owner ? githubOutlet([owner]) : null;
	return ref?.account ? ref : null;
}

/**
 * Whether a publisher is plainly the account `ref` names, and not one
 * product of it: its website is the account (or the account's GitHub
 * Pages site), or its name or slug fits the handle. "Mole", made for a
 * repository of tw93, is not github.com/tw93.
 */
export function isAccountPublisher(
	publisher: PublisherIdentity,
	ref: OutletRef
): boolean {
	const handle = ref.account;
	if (!handle) {
		return false;
	}
	const website = outletOfWebsite(publisher.website ?? undefined);
	const pages = `${handle.toLowerCase()}.${GITHUB_PAGES_HOST}`;
	return (
		website?.key === ref.key ||
		(ref.platform === "github" && website?.host === pages) ||
		[publisher.name, publisher.slug].some(
			(name) => !!name && nameFitsHandle(name, handle)
		)
	);
}

/**
 * Every key an existing publisher answers to: its website, and the GitHub
 * owner whose avatar is its logo when the publisher is plainly that owner
 * (how a publisher that came in with a repository is stored).
 */
export function publisherOutletKeys(publisher: PublisherIdentity): string[] {
	const keys = new Set<string>();
	const fromWebsite = outletOfWebsite(publisher.website ?? undefined);
	if (fromWebsite) {
		keys.add(fromWebsite.key);
	}
	const owner = avatarOwner(publisher);
	if (owner && isAccountPublisher(publisher, owner)) {
		keys.add(owner.key);
	}
	return [...keys];
}

/** The site icon of a host, the same picture the news cards show. */
export function hostIconUrl(host: string, size = 128): string {
	return `https://www.google.com/s2/favicons?domain=${host}&sz=${size}`;
}
