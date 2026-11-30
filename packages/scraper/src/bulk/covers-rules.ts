/**
 * Pure rules of the covers stage: which website to screenshot, which README
 * image to use, when a screenshot is blank or shows an error, a login wall,
 * a bot challenge or a parked page, and the order of the cover sources.
 * No network here; covers.ts does the fetching and the uploads.
 */
import type { CoverSource } from "@updatenight/types/entry";
import { looksParked } from "./page-text.ts";

/** Hosts that are never a project's own website. */
const NOT_A_WEBSITE_HOSTS = new Set([
	"github.com",
	"www.github.com",
	"gist.github.com",
	"raw.githubusercontent.com",
	"npmjs.com",
	"www.npmjs.com",
	"npm.im",
	"pypi.org",
	"crates.io",
	"docs.rs",
	"pkg.go.dev",
	"rubygems.org",
	"packagist.org",
	"www.nuget.org",
	"nuget.org",
	"marketplace.visualstudio.com",
	"open-vsx.org",
	"chromewebstore.google.com",
	"chrome.google.com",
	"x.com",
	"twitter.com",
	"discord.gg",
	"discord.com",
	"t.me",
	"youtube.com",
	"www.youtube.com",
	"youtu.be",
	"linkedin.com",
	"www.linkedin.com",
	"reddit.com",
	"www.reddit.com",
]);

const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);
const GITHUB_CARD_HOST = "opengraph.githubassets.com";

export type WebsiteOrigin = "homepage" | "repo-homepage" | "docs";

export interface WebsiteChoice {
	from: WebsiteOrigin;
	url: string;
}

/**
 * The URL as an https website, or undefined when it is not a project's own
 * site (GitHub, a package registry, a social network) or not a web URL.
 * A plain http address is upgraded to https.
 */
export function asWebsite(
	value: string | undefined | null
): string | undefined {
	if (!value) {
		return;
	}
	let url: URL;
	try {
		url = new URL(value.trim());
	} catch {
		return;
	}
	if (url.protocol === "http:") {
		url.protocol = "https:";
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		return;
	}
	const host = url.hostname.toLowerCase();
	if (NOT_A_WEBSITE_HOSTS.has(host)) {
		return;
	}
	url.hash = "";
	return url.href;
}

export function isGithubUrl(value: string | undefined | null): boolean {
	if (!value) {
		return false;
	}
	try {
		return GITHUB_HOSTS.has(new URL(value).hostname.toLowerCase());
	} catch {
		return false;
	}
}

export function isGithubCard(value: string | undefined | null): boolean {
	if (!value) {
		return false;
	}
	try {
		return new URL(value).hostname.toLowerCase() === GITHUB_CARD_HOST;
	} catch {
		return false;
	}
}

/**
 * The website to screenshot: the entry's own homepage when it is a real
 * site, else the `homepage` field of its GitHub repo, else its docs.
 */
export function chooseWebsite(input: {
	docsUrl?: string;
	homepageUrl?: string;
	repoHomepage?: string;
}): WebsiteChoice | null {
	const homepage = asWebsite(input.homepageUrl);
	if (homepage) {
		return { from: "homepage", url: homepage };
	}
	const repoHomepage = asWebsite(input.repoHomepage);
	if (repoHomepage) {
		return { from: "repo-homepage", url: repoHomepage };
	}
	const docs = asWebsite(input.docsUrl);
	if (docs) {
		return { from: "docs", url: docs };
	}
	return null;
}

/**
 * The homepageUrl and repoUrl an entry should carry: the website as the
 * homepage when the entry only had its GitHub repo there, and the repo kept
 * as repoUrl. Returns only the fields that change.
 */
export function websiteFields(input: {
	githubUrl?: string;
	homepageUrl?: string;
	repoHomepage?: string;
	repoUrl?: string;
}): { homepageUrl?: string; repoUrl?: string } {
	const fields: { homepageUrl?: string; repoUrl?: string } = {};
	const githubUrl =
		input.githubUrl ??
		(isGithubUrl(input.repoUrl) ? input.repoUrl : undefined) ??
		(isGithubUrl(input.homepageUrl) ? input.homepageUrl : undefined);
	if (githubUrl && !input.repoUrl) {
		fields.repoUrl = githubUrl;
	}
	const homepageIsSite = Boolean(asWebsite(input.homepageUrl));
	const site = asWebsite(input.repoHomepage);
	if (!homepageIsSite && site) {
		fields.homepageUrl = site;
	}
	return fields;
}

const README_MD_IMAGE_RE =
	/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g;
const README_HTML_IMAGE_RE = /<img\b[^>]*>/gi;
const README_REF_DEF_RE = /^\s*\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/gm;
const README_REF_IMAGE_RE = /!\[[^\]]*\]\[([^\]]*)\]/g;
const SRC_ATTR_RE = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const WIDTH_ATTR_RE = /\bwidth\s*=\s*["']?(\d+)(%?)/i;
const HEIGHT_ATTR_RE = /\bheight\s*=\s*["']?(\d+)(%?)/i;
const BADGE_RE =
	/(?:^|\.|\/\/)(?:img\.)?shields\.io\/|badgen\.net\/|badge\.fury\.io\/|\/badge(?:\.svg|s?\/|$|\?)|\/workflows\/[^/]+\/badge|\/actions\/workflows\/|codecov\.io\/|coveralls\.io\/|travis-ci\.(?:org|com)\/|circleci\.com\/.*\.svg|api\.producthunt\.com\/widgets|trendshift\.io\/|deepwiki\.com\/badge|api\.star-history\.com\/|contrib\.rocks\/|opencollective\.com\/.*\/(?:backers|sponsors|contributors)|buymeacoffee\.com\/|ko-fi\.com\/img|sonarcloud\.io\/api|snyk\.io\/test|app\.fossa\.(?:io|com)\/api|pepy\.tech\/badge|readthedocs\.org\/projects\/.*\/badge|github\.com\/[^/]+\/[^/]+\/actions/i;
const AVATAR_RE =
	/avatars\.githubusercontent\.com\/|gravatar\.com\/avatar|\/avatars?\//i;
const JUNK_NAME_RE = /(?:^|[/_-])(?:badge|favicon|avatar|icon)s?[\w-]*\.\w+$/i;
const SVG_RE = /\.svg(?:[?#].*)?$/i;
const CRLF_RE = /\r\n?/g;
const MIN_README_WIDTH = 300;
const GITHUB_BLOB_RE =
	/^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/(?:blob|raw)\/(.+)$/i;

/** The raw.githubusercontent.com base that README paths resolve against. */
export function readmeRawBase(owner: string, repo: string): string {
	return `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`;
}

function isSkippedImage(url: string): boolean {
	return (
		BADGE_RE.test(url) ||
		AVATAR_RE.test(url) ||
		SVG_RE.test(url) ||
		JUNK_NAME_RE.test(url.split("?")[0] ?? url)
	);
}

function resolveReadmeUrl(raw: string, base: string): string | undefined {
	const value = raw.trim();
	if (!value || value.startsWith("data:") || value.startsWith("#")) {
		return;
	}
	try {
		// A path that starts with "/" means the repo root, not the host root.
		const relative =
			value.startsWith("/") && !value.startsWith("//") ? value.slice(1) : value;
		const url = new URL(relative, base);
		if (url.protocol === "http:") {
			url.protocol = "https:";
		}
		if (url.protocol !== "https:" || url.username || url.password) {
			return;
		}
		const blob = GITHUB_BLOB_RE.exec(url.href);
		if (blob) {
			return `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`;
		}
		return url.href;
	} catch {
		return;
	}
}

function smallByAttribute(tag: string): boolean {
	for (const re of [WIDTH_ATTR_RE, HEIGHT_ATTR_RE]) {
		const match = re.exec(tag);
		if (match && !match[2]) {
			const size = Number(match[1]);
			const minimum = re === WIDTH_ATTR_RE ? MIN_README_WIDTH : 100;
			if (Number.isFinite(size) && size < minimum) {
				return true;
			}
		}
	}
	return false;
}

interface ReadmeImageHit {
	index: number;
	url: string;
}

function markdownImages(markdown: string): ReadmeImageHit[] {
	const hits: ReadmeImageHit[] = [];
	for (const match of markdown.matchAll(README_MD_IMAGE_RE)) {
		if (match[1]) {
			hits.push({ index: match.index ?? 0, url: match[1] });
		}
	}
	const refs = new Map<string, string>();
	for (const match of markdown.matchAll(README_REF_DEF_RE)) {
		if (match[1] && match[2]) {
			refs.set(match[1].toLowerCase(), match[2]);
		}
	}
	for (const match of markdown.matchAll(README_REF_IMAGE_RE)) {
		const url = refs.get((match[1] ?? "").toLowerCase());
		if (url) {
			hits.push({ index: match.index ?? 0, url });
		}
	}
	return hits;
}

function htmlImages(markdown: string): ReadmeImageHit[] {
	const hits: ReadmeImageHit[] = [];
	for (const match of markdown.matchAll(README_HTML_IMAGE_RE)) {
		const tag = match[0];
		const src = SRC_ATTR_RE.exec(tag);
		const url = src?.[1] ?? src?.[2] ?? src?.[3];
		if (url && !smallByAttribute(tag)) {
			hits.push({ index: match.index ?? 0, url });
		}
	}
	return hits;
}

/**
 * Candidate cover images of a README in document order: markdown and HTML
 * images, badges, avatars, SVGs, icons and images marked smaller than
 * 300 px left out, relative paths resolved against the repo's raw URL.
 */
export function pickReadmeImages(
	markdown: string,
	rawBase: string,
	max = 5
): string[] {
	const text = markdown.replace(CRLF_RE, "\n");
	const hits = [...markdownImages(text), ...htmlImages(text)].sort(
		(a, b) => a.index - b.index
	);
	const picked: string[] = [];
	for (const hit of hits) {
		const url = resolveReadmeUrl(hit.url, rawBase);
		if (!url || isSkippedImage(url) || picked.includes(url)) {
			continue;
		}
		picked.push(url);
		if (picked.length >= max) {
			break;
		}
	}
	return picked;
}

export interface ImageSize {
	height: number;
	type: "png" | "jpeg" | "gif" | "webp";
	width: number;
}

function u16be(bytes: Uint8Array, at: number): number {
	return (bytes[at] ?? 0) * 256 + (bytes[at + 1] ?? 0);
}

function u16le(bytes: Uint8Array, at: number): number {
	return (bytes[at] ?? 0) + (bytes[at + 1] ?? 0) * 256;
}

function u24le(bytes: Uint8Array, at: number): number {
	return u16le(bytes, at) + (bytes[at + 2] ?? 0) * 65_536;
}

function u32be(bytes: Uint8Array, at: number): number {
	return u16be(bytes, at) * 65_536 + u16be(bytes, at + 2);
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
	return String.fromCharCode(...bytes.subarray(at, at + length));
}

function jpegSize(bytes: Uint8Array): ImageSize | null {
	let at = 2;
	while (at + 9 < bytes.length) {
		if (bytes[at] !== 0xff) {
			return null;
		}
		const marker = bytes[at + 1] ?? 0;
		if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
			at += 2;
			continue;
		}
		const length = u16be(bytes, at + 2);
		const isFrame =
			marker >= 0xc0 &&
			marker <= 0xcf &&
			marker !== 0xc4 &&
			marker !== 0xc8 &&
			marker !== 0xcc;
		if (isFrame) {
			return {
				type: "jpeg",
				height: u16be(bytes, at + 5),
				width: u16be(bytes, at + 7),
			};
		}
		at += 2 + length;
	}
	return null;
}

function webpSize(bytes: Uint8Array): ImageSize | null {
	const chunk = ascii(bytes, 12, 4);
	if (chunk === "VP8X") {
		return {
			type: "webp",
			width: u24le(bytes, 24) + 1,
			height: u24le(bytes, 27) + 1,
		};
	}
	if (chunk === "VP8L") {
		const b0 = bytes[21] ?? 0;
		const b1 = bytes[22] ?? 0;
		const b2 = bytes[23] ?? 0;
		const b3 = bytes[24] ?? 0;
		return {
			type: "webp",
			width: 1 + (b1 % 64) * 256 + b0,
			height: 1 + (b3 % 16) * 1024 + b2 * 4 + Math.floor(b1 / 64),
		};
	}
	if (chunk === "VP8 ") {
		return {
			type: "webp",
			width: u16le(bytes, 26) % 16_384,
			height: u16le(bytes, 28) % 16_384,
		};
	}
	return null;
}

/** Width and height from the header of a PNG, JPEG, GIF or WebP file. */
export function imageSize(bytes: Uint8Array): ImageSize | null {
	if (bytes.length < 24) {
		return null;
	}
	if (ascii(bytes, 1, 3) === "PNG" && ascii(bytes, 12, 4) === "IHDR") {
		return { type: "png", width: u32be(bytes, 16), height: u32be(bytes, 20) };
	}
	if (ascii(bytes, 0, 3) === "GIF") {
		return { type: "gif", width: u16le(bytes, 6), height: u16le(bytes, 8) };
	}
	if (bytes[0] === 0xff && bytes[1] === 0xd8) {
		return jpegSize(bytes);
	}
	if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
		return webpSize(bytes);
	}
	return null;
}

const LOGO_NAME_RE = /(?:^|[/_-])(?:logo|icon|favicon|avatar)[\w-]*\.\w+$/i;
export const MIN_OG_WIDTH = 600;

/** Whether a site's og:image is a real preview, not a logo or favicon. */
export function isGoodOgImage(url: string, size: ImageSize | null): boolean {
	if (!size || size.width < MIN_OG_WIDTH || size.height < 200) {
		return false;
	}
	if (size.width / size.height < 1.2) {
		return false;
	}
	return !LOGO_NAME_RE.test(url.split("?")[0] ?? url);
}

/** Wider than this is a wordmark or banner strip, not a hero or screenshot. */
export const MAX_README_ASPECT = 3.5;

/** Whether a README image is large enough to be a cover and not a banner strip. */
export function isGoodReadmeImage(size: ImageSize | null): boolean {
	return Boolean(
		size &&
			size.width >= MIN_README_WIDTH &&
			size.height >= 120 &&
			size.width / size.height <= MAX_README_ASPECT
	);
}

export interface ShotStats {
	/** Share of pixels in the most common colour bucket, 0 to 1. */
	dominantShare: number;
	/** Standard deviation of the luminance, 0 to 255. */
	luminanceSpread: number;
}

/** Colour statistics of an RGBA pixel buffer (for example a downscaled shot). */
export function shotStats(rgba: ArrayLike<number>): ShotStats {
	const pixels = Math.floor(rgba.length / 4);
	if (pixels === 0) {
		return { dominantShare: 1, luminanceSpread: 0 };
	}
	const buckets = new Map<number, number>();
	let sum = 0;
	let sumSquares = 0;
	for (let i = 0; i < pixels; i++) {
		const r = rgba[i * 4] ?? 0;
		const g = rgba[i * 4 + 1] ?? 0;
		const b = rgba[i * 4 + 2] ?? 0;
		const key =
			Math.floor(r / 16) * 256 + Math.floor(g / 16) * 16 + Math.floor(b / 16);
		buckets.set(key, (buckets.get(key) ?? 0) + 1);
		const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		sum += luminance;
		sumSquares += luminance * luminance;
	}
	const mean = sum / pixels;
	const variance = Math.max(0, sumSquares / pixels - mean * mean);
	return {
		dominantShare: Math.max(...buckets.values()) / pixels,
		luminanceSpread: Math.sqrt(variance),
	};
}

/** A shot that is blank or almost one colour. */
export function isBlankShot(stats: ShotStats): boolean {
	return stats.dominantShare >= 0.975 || stats.luminanceSpread < 3;
}

export interface PageCheck {
	/** Final URL after redirects. */
	finalUrl: string;
	hasPasswordField: boolean;
	/** The start of the page's HTML, for the parked-domain check. */
	html: string;
	/** HTTP status of the main document, 0 when unknown. */
	status: number;
	/** Visible text of the page. */
	text: string;
	title: string;
	/** The URL that was opened. */
	url: string;
}

export type PageRejectReason =
	| "error-page"
	| "challenge"
	| "login-wall"
	| "parked";

const CHALLENGE_TITLE_RE =
	/^(?:just a moment|attention required|access denied|verifying you are human|security check|vercel security checkpoint|ddos-guard|one more step)\b/i;
const CHALLENGE_TEXT_RE =
	/verify(?:ing)? (?:that )?you are (?:a )?human|checking (?:if the site connection is secure|your browser)|enable javascript and cookies to continue|complete the security check|are you a robot|press (?:&|and) hold|ddos protection by|performance (?:&|and) security by cloudflare|please complete the captcha|cf-browser-verification|why have i been blocked|request unsuccessful\. incapsula/i;
const ERROR_TITLE_RE =
	/^(?:404|403|500|502|503|504)\b|\b(?:page not found|not found|bad gateway|service unavailable|internal server error|gateway time-?out|site not found|application error|deployment not found|no such app|this site can.t be reached|err_[a-z_]+)\b/i;
const ERROR_TEXT_RE =
	/\b(?:404[:\s-]+(?:page )?not found|this page could not be found|page not found|there isn.t a github pages site here|deployment(?:_| )not(?:_| )found|the deployment could not be found|no such app|application error|502 bad gateway|503 service unavailable|internal server error|this site can.t be reached|domain (?:is )?not configured|site not found|project not found|this app has been paused|the requested url was not found)\b/i;
const LOGIN_PATH_RE =
	/\/(?:login|log-in|signin|sign-in|sign_in|auth|sso|oauth|session\/new|users\/sign_in|account\/login)(?:[/?#]|$)/i;
const LOGIN_HOST_RE =
	/^(?:accounts\.google\.com|login\.microsoftonline\.com|auth0\.com|login\.|auth\.|sso\.|id\.)/i;
const SHORT_PAGE_CHARS = 700;
const LOGIN_PAGE_CHARS = 1500;

function isLoginUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return LOGIN_PATH_RE.test(url.pathname) || LOGIN_HOST_RE.test(url.hostname);
	} catch {
		return false;
	}
}

/**
 * Why a rendered page must not be used as a cover, or null when it can be:
 * an HTTP error or an error page, a bot challenge, a login wall, a parked
 * domain.
 */
export function rejectPage(page: PageCheck): PageRejectReason | null {
	const text = page.text.trim();
	const title = page.title.trim();
	if (
		CHALLENGE_TITLE_RE.test(title) ||
		CHALLENGE_TEXT_RE.test(text.slice(0, 3000))
	) {
		return "challenge";
	}
	if (page.status >= 400) {
		return "error-page";
	}
	if (
		ERROR_TITLE_RE.test(title) ||
		(text.length < SHORT_PAGE_CHARS && ERROR_TEXT_RE.test(text))
	) {
		return "error-page";
	}
	if (looksParked(page.html, text)) {
		return "parked";
	}
	const redirectedToLogin = isLoginUrl(page.finalUrl) && !isLoginUrl(page.url);
	if (
		redirectedToLogin ||
		(page.hasPasswordField && text.length < LOGIN_PAGE_CHARS)
	) {
		return "login-wall";
	}
	return null;
}

export interface CoverCandidate {
	source: Exclude<CoverSource, "pending">;
	url: string;
}

const SOURCE_ORDER: Record<CoverCandidate["source"], number> = {
	screenshot: 0,
	og: 1,
	readme: 2,
	"github-card": 3,
};

export const MAX_SCREENSHOTS = 4;

export interface CoverFields {
	coverSource: CoverSource;
	ogImage?: string;
	screenshots: string[];
}

/**
 * The cover fields from the images found, in the rule order screenshot,
 * og:image, README image, GitHub card. The cover is ogImage and the first
 * screenshot; the other images found follow as gallery items, then older
 * gallery images worth keeping, at most four in all. The GitHub card is
 * used only as the cover of last resort, never as a gallery item.
 * `pending` marks a cover that still waits for a screenshot.
 */
export function assembleCover(
	candidates: readonly CoverCandidate[],
	keep: readonly string[] = [],
	pending = false
): CoverFields | null {
	const sorted = [...candidates].sort(
		(a, b) => SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source]
	);
	const cover = sorted[0];
	if (!cover) {
		return null;
	}
	const gallery = [cover.url];
	const extras = [
		...sorted.slice(1).filter((item) => item.source !== "github-card"),
	].map((item) => item.url);
	for (const url of [...extras, ...keep]) {
		if (
			gallery.length < MAX_SCREENSHOTS &&
			!gallery.includes(url) &&
			url.startsWith("https://") &&
			!isGithubCard(url)
		) {
			gallery.push(url);
		}
	}
	return {
		coverSource:
			pending && cover.source !== "screenshot" ? "pending" : cover.source,
		ogImage: cover.url,
		screenshots: gallery,
	};
}
