import {
	isComponentSlug,
	isSafeComponentMediaUrl,
} from "@updatenight/types/component-library";
import {
	COMPONENT_DEMO_IDS,
	type ComponentDemoId,
	type ComponentPreview,
} from "@updatenight/types/entry";
import { decodeEntities } from "./bulk/page-text.ts";
import type { ComponentLibraryNetwork } from "./component-libraries-fetch.ts";

export const MAX_COMPONENTS_PER_LIBRARY = 400;
const TRAILING_SLASHES_RE = /\/+$/;
const COMPONENT_ANCHOR_RE = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
const ANCHOR_START_RE = /^<a\b[^>]*>/i;
const ANCHOR_END_RE = /<\/a>$/i;
const META_TAG_RE = /<meta\b[^>]*>/gi;
const HTML_TAG_RE = /<[^<>]+>/g;
const HTML_WHITESPACE_RE = /\s+/g;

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

function getAttribute(tag: string, name: string): string | undefined {
	const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = new RegExp(
		`\\b${escapedName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
		"i"
	).exec(tag);
	const value = match?.[1] ?? match?.[2] ?? match?.[3];
	return value ? decodeEntities(value.trim()) : undefined;
}

function extractTagText(html: string, tagName: string): string | undefined {
	const match = new RegExp(
		`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
		"i"
	).exec(html);
	const text = match?.[1]
		?.replace(/<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi, " ")
		.replace(/<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi, " ")
		// The copy button in a heading of Rust's docs is no part of the name
		.replace(/<button\b[^>]*>[\s\S]*?<\/button\b[^>]*>/gi, " ")
		.replace(/<[^<>]+>/g, " ");
	return text
		? decodeEntities(text).replace(/\s+/g, " ").trim() || undefined
		: undefined;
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
		name: decodeEntities(innerText).trim() || titleFromSlug(slug),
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
