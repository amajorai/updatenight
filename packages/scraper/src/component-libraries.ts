import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import type { EntryDocument } from "@updatenight/db/models/entry.model";
import {
	buildComponentEntrySlug,
	isComponentSlug,
	isSafeComponentMediaUrl,
} from "@updatenight/types/component-library";
import {
	COMPONENT_DEMO_IDS,
	type ComponentDemoId,
	type ComponentPreview,
} from "@updatenight/types/entry";
import { z } from "zod";

export const MAX_COMPONENTS_PER_LIBRARY = 400;
const MAX_HTML_BYTES = 2_000_000;
const MAX_REDIRECTS = 4;
const COMPONENT_BATCH_SIZE = 3;
const IPV4_MAPPED_RE = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/;
const IPV6_LINK_LOCAL_RE = /^fe[89ab]/;
const TRAILING_DOT_RE = /\.$/;
const TRAILING_SLASHES_RE = /\/+$/;
const COMPONENT_ANCHOR_RE = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
const ANCHOR_START_RE = /^<a\b[^>]*>/i;
const ANCHOR_END_RE = /<\/a>$/i;
const META_TAG_RE = /<meta\b[^>]*>/gi;
const HTML_TAG_RE = /<[^>]+>/g;
const HTML_WHITESPACE_RE = /\s+/g;
const HTML_CONTENT_TYPE_RE =
	/^text\/html(?:;|$)|^application\/xhtml\+xml(?:;|$)/i;
const COMPONENT_LIBRARY_CONFIG_SCHEMA = z.object({
	homepageUrl: z.string().url().optional(),
	name: z.string().trim().min(1).max(120),
	repoUrl: z.string().url().optional(),
});
type ComponentLibraryConfig = z.infer<typeof COMPONENT_LIBRARY_CONFIG_SCHEMA>;
type EntryModel = typeof import("@updatenight/db")["Entry"];

export interface ComponentLibraryPageLink {
	name: string;
	slug: string;
	url: string;
}

export interface ComponentLibraryIndex {
	components: ComponentLibraryPageLink[];
	description?: string;
	image?: string;
	title?: string;
	video?: string;
}

export interface ComponentPageMetadata {
	description?: string;
	image?: string;
	title?: string;
	video?: string;
}

interface PublicHtmlPage {
	html: string;
	url: string;
}

interface ComponentLibraryNetwork {
	assertPublicHttpsUrl: typeof assertPublicHttpsUrl;
	fetchPublicHtml: typeof fetchPublicHtml;
}

interface ComponentLibraryScrapeJob {
	completedAt?: Date;
	errors: string[];
	extractedCount: number;
	inputSize: number;
	save: () => Promise<unknown>;
	status: "queued" | "running" | "done" | "failed";
}

/**
 * A public fetch failure the bulk pipeline can tell apart: an unresolvable
 * host or HTTP 404/410 means a dead link, other failures do not.
 */
export class PublicFetchError extends Error {
	readonly code: "content-type" | "dns" | "http" | "redirect";
	/** The redirect target, for a redirect the caller chose not to follow. */
	readonly location?: string;
	readonly status?: number;

	constructor(
		message: string,
		code: "content-type" | "dns" | "http" | "redirect",
		status?: number,
		location?: string
	) {
		super(message);
		this.name = "PublicFetchError";
		this.code = code;
		this.status = status;
		this.location = location;
	}
}

interface ResolvedPublicUrl {
	address: LookupAddress;
	url: URL;
}

function isPublicIpv4(address: string): boolean {
	const parts = address.split(".").map(Number);
	if (parts.length !== 4 || parts.some((part) => part < 0 || part > 255)) {
		return false;
	}
	const [first, second, third] = parts;
	if (first === undefined || second === undefined || third === undefined) {
		return false;
	}
	return !(
		first === 0 ||
		first === 10 ||
		first === 127 ||
		first >= 224 ||
		(first === 100 && second >= 64 && second <= 127) ||
		(first === 169 && second === 254) ||
		(first === 172 && second >= 16 && second <= 31) ||
		(first === 192 && second === 168) ||
		(first === 192 && second === 0 && (third === 0 || third === 2)) ||
		(first === 192 && second === 88 && third === 99) ||
		(first === 198 && (second === 18 || second === 19)) ||
		(first === 198 && second === 51 && third === 100) ||
		(first === 203 && second === 0 && third === 113)
	);
}

function isPublicIpAddress(address: string): boolean {
	if (isIP(address) === 4) {
		return isPublicIpv4(address);
	}
	if (isIP(address) !== 6) {
		return false;
	}

	const normalized = address.toLowerCase();
	const mappedIpv4 = IPV4_MAPPED_RE.exec(normalized)?.[1];
	if (mappedIpv4) {
		return isPublicIpv4(mappedIpv4);
	}
	if (
		normalized === "::" ||
		normalized === "::1" ||
		normalized.startsWith("fc") ||
		normalized.startsWith("fd") ||
		IPV6_LINK_LOCAL_RE.test(normalized) ||
		normalized.startsWith("ff") ||
		normalized.startsWith("2001:db8:") ||
		normalized.startsWith("2001:0:") ||
		normalized.startsWith("2002:")
	) {
		return false;
	}

	const firstHextet = Number.parseInt(normalized.split(":")[0] ?? "0", 16);
	return firstHextet >= 0x20_00 && firstHextet <= 0x3f_ff;
}

async function resolvePublicHttpsUrl(
	value: string
): Promise<ResolvedPublicUrl> {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error("Enter a valid HTTPS URL");
	}

	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		(url.port && url.port !== "443")
	) {
		throw new Error("Scrape URLs must use HTTPS on the standard port");
	}

	const hostname = url.hostname
		.replace(/^\[|\]$/g, "")
		.replace(TRAILING_DOT_RE, "");
	if (url.hostname.endsWith(".")) {
		url.hostname = url.hostname.slice(0, -1);
	}
	if (
		!hostname ||
		hostname === "localhost" ||
		hostname.endsWith(".localhost") ||
		hostname.endsWith(".local") ||
		hostname.endsWith(".internal") ||
		hostname.endsWith(".test")
	) {
		throw new Error("Scrape URLs must use a public hostname");
	}

	const ipVersion = isIP(hostname);
	let addresses: LookupAddress[];
	if (ipVersion) {
		if (!isPublicIpAddress(hostname)) {
			throw new Error("Scrape URLs cannot point to a private IP address");
		}
		addresses = [{ address: hostname, family: ipVersion }];
	} else {
		try {
			addresses = await dnsLookup(hostname, { all: true, verbatim: true });
		} catch {
			throw new PublicFetchError(
				"Scrape URL hostname could not be resolved",
				"dns"
			);
		}
		if (
			addresses.length === 0 ||
			addresses.some((record) => !isPublicIpAddress(record.address))
		) {
			throw new Error("Scrape URLs must resolve only to public IP addresses");
		}
	}

	url.hash = "";
	const address = addresses[0];
	if (!address) {
		throw new Error("Scrape URL hostname could not be resolved");
	}
	return { address, url };
}

type LookupCallback = (
	error: NodeJS.ErrnoException | null,
	address: string | LookupAddress[],
	family?: number
) => void;

/**
 * A socket lookup pinned to the address that passed the public check, so a
 * second DNS answer cannot point the request somewhere private. Bun asks
 * with `all: true` and then needs the list form; answering with a bare
 * address there fails every request with "Invalid IP address".
 */
export function pinnedLookup(address: LookupAddress) {
	return (
		_host: string,
		options: { all?: boolean } | undefined,
		callback: LookupCallback
	): void => {
		if (options?.all) {
			callback(null, [address]);
			return;
		}
		callback(null, address.address, address.family);
	};
}

export async function assertPublicHttpsUrl(value: string): Promise<URL> {
	return (await resolvePublicHttpsUrl(value)).url;
}

async function readBoundedBody(response: IncomingMessage): Promise<string> {
	const contentLength = Number(response.headers["content-length"]);
	if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
		throw new Error("Component pages must be smaller than 2 MB");
	}
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;
	for await (const chunk of response) {
		const bytes = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
		totalBytes += bytes.byteLength;
		if (totalBytes > MAX_HTML_BYTES) {
			response.destroy();
			throw new Error("Component pages must be smaller than 2 MB");
		}
		chunks.push(bytes);
	}

	const bytes = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

const HTML_ACCEPT = "text/html,application/xhtml+xml";

function requestPublicHtml(
	url: URL,
	address: LookupAddress,
	accept: string = HTML_ACCEPT,
	extraHeaders: Record<string, string> = {}
): Promise<IncomingMessage> {
	return new Promise((resolve, reject) => {
		const hostname = url.hostname.replace(/^\[|\]$/g, "");
		const request = httpsRequest(
			url,
			{
				headers: {
					...extraHeaders,
					Accept: accept,
					"User-Agent": "UpdateNightBot/1.0 (+https://updatenight.com)",
				},
				lookup: pinnedLookup(address),
				signal: AbortSignal.timeout(10_000),
				...(isIP(hostname) ? {} : { servername: hostname }),
			},
			resolve
		);
		request.once("error", reject);
		request.end();
	});
}

/** Options of one guarded request that is not a plain HTML page fetch. */
export interface PublicRequestOptions {
	accept?: string;
	/**
	 * Decides whether a redirect is followed. Returning false stops the
	 * request with a `redirect` error that carries the target. Default: every
	 * public HTTPS redirect is followed, as for HTML pages.
	 */
	allowRedirect?: (from: URL, to: URL) => boolean;
	/**
	 * Extra request headers for one host only, for example a token for
	 * api.github.com. They are sent only while the request URL is on
	 * `host`, never after a redirect to another host.
	 */
	hostHeaders?: { headers: Record<string, string>; host: string };
}

export interface PublicResponse {
	response: IncomingMessage;
	url: string;
}

/**
 * The guarded request path shared by every fetch here: public HTTPS only,
 * DNS pinned to the checked address, every redirect target checked again,
 * the same redirect cap. Answers with the open 2xx response; the caller
 * checks its content type and reads it with a bounded reader.
 */
export async function openPublicResponse(
	value: string,
	options: PublicRequestOptions = {}
): Promise<PublicResponse> {
	let resolved = await resolvePublicHttpsUrl(value);
	for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
		const extraHeaders =
			options.hostHeaders && resolved.url.hostname === options.hostHeaders.host
				? options.hostHeaders.headers
				: {};
		const response = await requestPublicHtml(
			resolved.url,
			resolved.address,
			options.accept ?? HTML_ACCEPT,
			extraHeaders
		);

		const statusCode = response.statusCode ?? 0;
		if (statusCode >= 300 && statusCode < 400) {
			const location = response.headers.location;
			response.destroy();
			if (!location || redirectCount === MAX_REDIRECTS) {
				throw new Error("Scrape URL exceeded the redirect limit");
			}
			const target = new URL(location, resolved.url);
			if (
				options.allowRedirect &&
				!options.allowRedirect(resolved.url, target)
			) {
				throw new PublicFetchError(
					`Redirect to ${target.origin}${target.pathname} was not followed`,
					"redirect",
					statusCode,
					target.href
				);
			}
			resolved = await resolvePublicHttpsUrl(target.href);
			continue;
		}

		if (statusCode < 200 || statusCode >= 300) {
			response.destroy();
			throw new PublicFetchError(
				`Component page returned HTTP ${statusCode}`,
				"http",
				statusCode
			);
		}
		return { response, url: resolved.url.href };
	}
	throw new Error("Scrape URL exceeded the redirect limit");
}

function responseContentTypes(response: IncomingMessage): string[] {
	const contentTypeHeader = response.headers["content-type"];
	const contentTypes: string[] = [];
	if (Array.isArray(contentTypeHeader)) {
		contentTypes.push(...contentTypeHeader);
	} else if (contentTypeHeader) {
		contentTypes.push(contentTypeHeader);
	}
	return contentTypes;
}

/**
 * An HTML page through the guarded path. `options` can stop redirects the
 * caller does not want to follow (the deals stage keeps to one host, so
 * robots.txt is checked for every host it reads).
 */
export async function fetchPublicHtml(
	value: string,
	options: PublicRequestOptions = {}
): Promise<PublicHtmlPage> {
	const { response, url } = await openPublicResponse(value, options);
	if (
		responseContentTypes(response).some(
			(contentType) => !HTML_CONTENT_TYPE_RE.test(contentType)
		)
	) {
		response.destroy();
		throw new PublicFetchError("Component pages must be HTML", "content-type");
	}
	return { html: await readBoundedBody(response), url };
}

export interface PublicTextPage {
	text: string;
	url: string;
}

/**
 * A JSON or XML document through the same guarded path as HTML pages. The
 * response must name one of `allowedContentTypes` (media type only, no
 * parameters), and the body has the same 2 MB cap.
 */
export async function fetchPublicText(
	value: string,
	allowedContentTypes: readonly string[],
	options: PublicRequestOptions = {}
): Promise<PublicTextPage> {
	const allowed = allowedContentTypes.map((type) => type.toLowerCase());
	const { response, url } = await openPublicResponse(value, {
		...options,
		accept: options.accept ?? allowed.join(","),
	});
	const contentTypes = responseContentTypes(response);
	const accepted =
		contentTypes.length > 0 &&
		contentTypes.every((contentType) =>
			allowed.includes((contentType.split(";")[0] ?? "").trim().toLowerCase())
		);
	if (!accepted) {
		response.destroy();
		throw new PublicFetchError(
			`Expected ${allowed.join(" or ")}`,
			"content-type"
		);
	}
	return { text: await readBoundedBody(response), url };
}

function decodeHtml(value: string): string {
	return value
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">");
}

function getAttribute(tag: string, name: string): string | undefined {
	const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = new RegExp(
		`\\b${escapedName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
		"i"
	).exec(tag);
	const value = match?.[1] ?? match?.[2] ?? match?.[3];
	return value ? decodeHtml(value.trim()) : undefined;
}

function extractTagText(html: string, tagName: string): string | undefined {
	const match = new RegExp(
		`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
		"i"
	).exec(html);
	const text = match?.[1]
		?.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return text ? decodeHtml(text) : undefined;
}

function extractMeta(html: string, key: string): string | undefined {
	for (const match of html.matchAll(META_TAG_RE)) {
		const tag = match[0];
		const property = getAttribute(tag, "property") ?? getAttribute(tag, "name");
		if (property?.toLowerCase() === key.toLowerCase()) {
			return getAttribute(tag, "content");
		}
	}
	return;
}

function resolveHttpsMedia(
	value: string | undefined,
	baseUrl: string
): string | undefined {
	if (!value) {
		return;
	}
	try {
		const url = new URL(value, baseUrl);
		if (!isSafeComponentMediaUrl(url.href) || url.username || url.password) {
			return;
		}
		return url.href;
	} catch {
		return;
	}
}

export function extractPageMetadata(
	html: string,
	pageUrl: string
): ComponentPageMetadata {
	const videoType = extractMeta(html, "og:video:type")?.toLowerCase();
	const video =
		videoType === "video/mp4" || videoType === "video/webm"
			? resolveHttpsMedia(
					extractMeta(html, "og:video:secure_url") ??
						extractMeta(html, "og:video:url") ??
						extractMeta(html, "og:video"),
					pageUrl
				)
			: undefined;
	return {
		description:
			extractMeta(html, "og:description") ??
			extractMeta(html, "description") ??
			undefined,
		image: resolveHttpsMedia(
			extractMeta(html, "og:image") ?? extractMeta(html, "twitter:image"),
			pageUrl
		),
		title:
			extractTagText(html, "h1") ??
			extractMeta(html, "og:title") ??
			extractTagText(html, "title"),
		video,
	};
}

export async function retainPublicMedia(
	metadata: ComponentPageMetadata,
	assertUrl: ComponentLibraryNetwork["assertPublicHttpsUrl"]
): Promise<ComponentPageMetadata> {
	const validateMedia = async (value: string | undefined) => {
		if (!value) {
			return;
		}
		try {
			return (await assertUrl(value)).href;
		} catch {
			return;
		}
	};
	const [image, video] = await Promise.all([
		validateMedia(metadata.image),
		validateMedia(metadata.video),
	]);
	return { ...metadata, image, video };
}

export function titleFromSlug(slug: string): string {
	return slug
		.split("-")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

export function parseComponentLibraryIndex(
	indexUrl: string,
	html: string
): ComponentLibraryIndex {
	const baseUrl = new URL(indexUrl);
	const basePath = baseUrl.pathname.replace(TRAILING_SLASHES_RE, "");
	if (!basePath) {
		throw new Error("Use a component index page URL, not the library homepage");
	}
	const prefix = `${basePath}/`;
	const components = new Map<string, ComponentLibraryPageLink>();
	for (const match of html.matchAll(COMPONENT_ANCHOR_RE)) {
		const component = parseComponentAnchor(match[0], baseUrl, prefix);
		if (component && !components.has(component.slug)) {
			components.set(component.slug, component);
		}
		if (components.size >= MAX_COMPONENTS_PER_LIBRARY) {
			break;
		}
	}

	const metadata = extractPageMetadata(html, indexUrl);
	return {
		components: [...components.values()],
		description: metadata.description,
		image: metadata.image,
		title: metadata.title,
		video: metadata.video,
	};
}

function parseComponentAnchor(
	anchor: string,
	baseUrl: URL,
	prefix: string
): ComponentLibraryPageLink | undefined {
	const startTag = ANCHOR_START_RE.exec(anchor)?.[0];
	const rawHref = startTag ? getAttribute(startTag, "href") : undefined;
	if (!rawHref) {
		return;
	}

	let url: URL;
	try {
		url = new URL(rawHref, baseUrl);
	} catch {
		return;
	}
	if (url.origin !== baseUrl.origin || url.protocol !== "https:") {
		return;
	}
	const path = url.pathname.replace(TRAILING_SLASHES_RE, "");
	if (!path.startsWith(prefix)) {
		return;
	}
	const componentPath = path.slice(prefix.length);
	if (componentPath.includes("/")) {
		return;
	}

	let slug: string;
	try {
		slug = decodeURIComponent(componentPath).toLowerCase();
	} catch {
		return;
	}
	if (!isComponentSlug(slug)) {
		return;
	}

	const innerText = anchor
		.replace(ANCHOR_START_RE, "")
		.replace(ANCHOR_END_RE, "")
		.replace(HTML_TAG_RE, " ")
		.replace(HTML_WHITESPACE_RE, " ")
		.trim();
	url.search = "";
	url.hash = "";
	return {
		name: decodeHtml(innerText) || titleFromSlug(slug),
		slug,
		url: url.href,
	};
}

export function chooseComponentPreview(
	componentSlug: string,
	metadata: ComponentPageMetadata,
	useShadcnDemo: boolean
): ComponentPreview | undefined {
	if (
		useShadcnDemo &&
		(COMPONENT_DEMO_IDS as readonly string[]).includes(componentSlug)
	) {
		return { demoId: componentSlug as ComponentDemoId, type: "demo" };
	}
	if (metadata.video) {
		return { type: "video", url: metadata.video };
	}
	return metadata.image ? { type: "image", url: metadata.image } : undefined;
}

function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function getHomepageCandidates(homepageUrl: string): string[] {
	const withoutTrailingSlash = homepageUrl.endsWith("/")
		? homepageUrl.slice(0, -1)
		: homepageUrl;
	return [
		...new Set([homepageUrl, withoutTrailingSlash, `${withoutTrailingSlash}/`]),
	];
}

async function findUniqueLibrarySlug(
	Entry: EntryModel,
	baseSlug: string,
	homepageUrl: string
): Promise<string> {
	const hostSlug = slugify(new URL(homepageUrl).hostname).slice(0, 24);
	for (let suffix = 0; suffix < 100; suffix++) {
		const candidate =
			suffix === 0
				? baseSlug
				: `${baseSlug}-${hostSlug}${suffix > 1 ? `-${suffix}` : ""}`;
		const collision = await Entry.findOne({
			kind: "component-library",
			slug: candidate,
		});
		if (!collision) {
			return candidate;
		}
	}
	throw new Error("Could not create a unique component library slug");
}

async function upsertLibrary(
	Entry: EntryModel,
	jobId: string,
	config: ComponentLibraryConfig,
	componentsPage: PublicHtmlPage,
	homepageUrl: string,
	repoUrl: string | undefined,
	metadata: ComponentPageMetadata
): Promise<EntryDocument> {
	const existing = (await Entry.findOne({
		kind: "component-library",
		homepageUrl: { $in: getHomepageCandidates(homepageUrl) },
	})) as unknown as EntryDocument | null;
	if (existing) {
		existing.name = config.name;
		existing.homepageUrl = homepageUrl;
		existing.docsUrl = componentsPage.url;
		existing.repoUrl = repoUrl ?? existing.repoUrl;
		existing.tagline = metadata.description ?? existing.tagline;
		existing.description = metadata.description ?? existing.description;
		if (metadata.image) {
			existing.ogImage = metadata.image;
		}
		await existing.save();
		return existing;
	}

	const baseSlug = slugify(config.name);
	if (!baseSlug) {
		throw new Error("Library name must contain letters or numbers");
	}
	const librarySlug = await findUniqueLibrarySlug(Entry, baseSlug, homepageUrl);

	return (await Entry.create({
		kind: "component-library",
		slug: librarySlug,
		name: config.name,
		tagline: metadata.description ?? "",
		description: metadata.description ?? "",
		homepageUrl,
		docsUrl: componentsPage.url,
		...(repoUrl ? { repoUrl } : {}),
		categories: ["components"],
		tags: ["component library"],
		pricing: "unknown",
		status: "draft",
		source: { kind: "component-library", ref: jobId },
		screenshots: metadata.image ? [metadata.image] : [],
		...(metadata.image ? { ogImage: metadata.image } : {}),
	})) as unknown as EntryDocument;
}

async function upsertComponentPage(
	Entry: EntryModel,
	jobId: string,
	library: EntryDocument,
	libraryName: string,
	repoUrl: string | undefined,
	component: ComponentLibraryPageLink,
	useShadcnDemos: boolean,
	network: ComponentLibraryNetwork
): Promise<void> {
	const page = await network.fetchPublicHtml(component.url);
	const metadata = await retainPublicMedia(
		extractPageMetadata(page.html, page.url),
		network.assertPublicHttpsUrl
	);
	const preview = chooseComponentPreview(
		component.slug,
		metadata,
		useShadcnDemos
	);
	const existing = (await Entry.findOne({
		kind: "component",
		parentLibraryId: library._id,
		componentSlug: component.slug,
	})) as unknown as EntryDocument | null;
	const values = {
		name: component.name || metadata.title || component.slug,
		tagline: metadata.description ?? "",
		description: metadata.description ?? "",
		homepageUrl: page.url,
		docsUrl: page.url,
		...(repoUrl ? { repoUrl } : {}),
		categories: ["components"],
		tags: [libraryName, "component"],
		parentLibraryId: library._id,
		componentLibrarySlug: library.slug,
		componentSlug: component.slug,
		...(preview ? { componentPreview: preview } : {}),
		...(metadata.image
			? { ogImage: metadata.image, screenshots: [metadata.image] }
			: {}),
	};

	if (existing) {
		Object.assign(existing, values);
		await existing.save();
		return;
	}

	await Entry.create({
		...values,
		kind: "component",
		slug: buildComponentEntrySlug(library._id.toString(), component.slug),
		pricing: "unknown",
		status: "draft",
		source: { kind: "component-library", ref: jobId },
	});
}

async function importComponentBatch(
	Entry: EntryModel,
	jobId: string,
	job: ComponentLibraryScrapeJob,
	library: EntryDocument,
	libraryName: string,
	repoUrl: string | undefined,
	components: ComponentLibraryPageLink[],
	useShadcnDemos: boolean,
	network: ComponentLibraryNetwork
): Promise<void> {
	const results = await Promise.allSettled(
		components.map((component) =>
			upsertComponentPage(
				Entry,
				jobId,
				library,
				libraryName,
				repoUrl,
				component,
				useShadcnDemos,
				network
			)
		)
	);
	for (let index = 0; index < results.length; index++) {
		const result = results[index];
		const component = components[index];
		if (!(result && component)) {
			continue;
		}
		if (result.status === "fulfilled") {
			job.extractedCount++;
		} else {
			job.errors = [
				...job.errors,
				`${component.slug}: ${errorMessage(result.reason)}`,
			];
		}
	}
	await job.save();
}

export async function runComponentLibraryImport(
	jobId: string,
	rawSourceId: string,
	networkOverrides: Partial<ComponentLibraryNetwork> = {}
): Promise<void> {
	const network: ComponentLibraryNetwork = {
		assertPublicHttpsUrl,
		fetchPublicHtml,
		...networkOverrides,
	};
	const { Entry, RawSource, ScrapeJob } = await import("@updatenight/db");
	const [jobResult, source] = await Promise.all([
		ScrapeJob.findById(jobId),
		RawSource.findById(rawSourceId),
	]);
	const job = jobResult as unknown as ComponentLibraryScrapeJob | null;
	if (!(job && source)) {
		return;
	}

	job.status = "running";
	await job.save();
	try {
		const config = COMPONENT_LIBRARY_CONFIG_SCHEMA.parse(source.rawPayload);
		const componentsPage = await network.fetchPublicHtml(source.url ?? "");
		const homepageUrl = config.homepageUrl
			? (await network.assertPublicHttpsUrl(config.homepageUrl)).href
			: new URL(componentsPage.url).origin;
		const repoUrl = config.repoUrl
			? (await network.assertPublicHttpsUrl(config.repoUrl)).href
			: undefined;
		const index = parseComponentLibraryIndex(
			componentsPage.url,
			componentsPage.html
		);
		const libraryMetadata = await retainPublicMedia(
			index,
			network.assertPublicHttpsUrl
		);
		const useShadcnDemos =
			new URL(componentsPage.url).hostname === "ui.shadcn.com";
		if (index.components.length === 0) {
			throw new Error("No component links were found under the index URL");
		}
		const library = await upsertLibrary(
			Entry,
			jobId,
			config,
			componentsPage,
			homepageUrl,
			repoUrl,
			libraryMetadata
		);

		job.inputSize = index.components.length + 1;
		job.extractedCount = 1;
		await job.save();

		for (
			let batchStart = 0;
			batchStart < index.components.length;
			batchStart += COMPONENT_BATCH_SIZE
		) {
			await importComponentBatch(
				Entry,
				jobId,
				job,
				library,
				config.name,
				repoUrl,
				index.components.slice(batchStart, batchStart + COMPONENT_BATCH_SIZE),
				useShadcnDemos,
				network
			);
		}

		source.processed = true;
		await source.save();
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
	} catch (error) {
		job.errors = [...job.errors, errorMessage(error)];
		job.status = "failed";
		job.completedAt = new Date();
		await job.save();
	}
}
