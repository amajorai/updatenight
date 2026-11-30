/**
 * Source 1 of component discovery: the shadcn registry format most shadcn
 * style libraries publish (`/r/registry.json` and friends).
 */
import {
	isSkippedComponentSlug,
	nameFromSlug,
	toComponentSlug,
} from "./names.ts";

/** Registry item types that are components a visitor can add. */
const COMPONENT_ITEM_TYPES = new Set([
	"registry:ui",
	"registry:component",
	"registry:block",
]);
const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 1500;

export interface RegistryComponent {
	block: boolean;
	description?: string;
	/** The item name as the registry writes it, for its item URL. */
	itemName: string;
	name: string;
	slug: string;
}

export interface ParsedRegistry {
	components: RegistryComponent[];
	homepage?: string;
	name?: string;
}

function text(value: unknown, max: number): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const trimmed = value.replace(/\s+/g, " ").trim().slice(0, max);
	return trimmed || undefined;
}

function parseItem(raw: unknown): RegistryComponent | undefined {
	if (!raw || typeof raw !== "object") {
		return;
	}
	const item = raw as Record<string, unknown>;
	const itemName = typeof item.name === "string" ? item.name.trim() : "";
	const type = typeof item.type === "string" ? item.type : "";
	if (!(itemName && COMPONENT_ITEM_TYPES.has(type))) {
		return;
	}
	const slug = toComponentSlug(itemName);
	if (!slug || isSkippedComponentSlug(slug)) {
		return;
	}
	return {
		block: type === "registry:block",
		description: text(item.description, MAX_DESCRIPTION_LENGTH),
		itemName,
		name: text(item.title, MAX_TITLE_LENGTH) ?? nameFromSlug(slug),
		slug,
	};
}

/**
 * Parses a registry document: the object form `{ name, homepage, items }`
 * or the array form of `/r/index.json`. Keeps ui, component and block
 * items, drops libs, hooks, themes, styles, examples, internal items and
 * helper names, and keeps the first item of each slug. Returns undefined
 * when the text is not a registry at all.
 */
export function parseShadcnRegistry(
	textValue: string,
	maxComponents: number
): ParsedRegistry | undefined {
	let data: unknown;
	try {
		data = JSON.parse(textValue);
	} catch {
		return;
	}
	let items: unknown[];
	let name: string | undefined;
	let homepage: string | undefined;
	if (Array.isArray(data)) {
		items = data;
	} else if (
		data &&
		typeof data === "object" &&
		Array.isArray((data as { items?: unknown }).items)
	) {
		const registry = data as {
			homepage?: unknown;
			items: unknown[];
			name?: unknown;
		};
		items = registry.items;
		name = text(registry.name, MAX_TITLE_LENGTH);
		homepage = text(registry.homepage, 2048);
	} else {
		return;
	}

	const components = new Map<string, RegistryComponent>();
	for (const raw of items) {
		const component = parseItem(raw);
		if (component && !components.has(component.slug)) {
			components.set(component.slug, component);
		}
		if (components.size >= maxComponents) {
			break;
		}
	}
	return { components: [...components.values()], homepage, name };
}

function withoutTrailingSlash(value: string): string {
	return value.endsWith("/") ? value.slice(0, -1) : value;
}

function httpsBase(value: string | undefined): string | undefined {
	if (!value) {
		return;
	}
	try {
		const url = new URL(value);
		if (url.protocol !== "https:" || url.hostname === "github.com") {
			return;
		}
		url.search = "";
		url.hash = "";
		return withoutTrailingSlash(url.href);
	} catch {
		return;
	}
}

function originOf(value: string | undefined): string | undefined {
	const base = httpsBase(value);
	return base ? new URL(base).origin : undefined;
}

/**
 * Registry URLs to try, in order: under the homepage, under its origin,
 * under the docs origin, then `registry.json` at the root of the GitHub
 * repository. GitHub pages are never a registry host.
 */
export function registryCandidateUrls(input: {
	docsUrl?: string;
	github?: { owner: string; repo: string };
	homepageUrl?: string;
}): string[] {
	const bases = [
		httpsBase(input.homepageUrl),
		originOf(input.homepageUrl),
		originOf(input.docsUrl),
	].filter((base): base is string => Boolean(base));
	const urls: string[] = [];
	for (const base of new Set(bases)) {
		urls.push(
			`${base}/r/registry.json`,
			`${base}/registry.json`,
			`${base}/r/index.json`
		);
	}
	if (input.github) {
		urls.push(
			`https://raw.githubusercontent.com/${input.github.owner}/${input.github.repo}/HEAD/registry.json`
		);
	}
	return [...new Set(urls)];
}

/**
 * Where the item JSON of a registry lives: `{origin}/r/{name}.json` of the
 * registry that answered. Undefined for a registry read from GitHub, which
 * hosts no item files.
 */
export function registryItemUrl(
	registryUrl: string,
	itemName: string
): string | undefined {
	const url = new URL(registryUrl);
	if (url.hostname === "raw.githubusercontent.com") {
		return;
	}
	return `${url.origin}/r/${encodeURIComponent(itemName)}.json`;
}

/**
 * The install command of one item. The shadcn registry itself installs by
 * name; every other registry by item URL.
 */
export function registryInstallSnippet(
	itemUrl: string,
	itemName: string
): string {
	const url = new URL(itemUrl);
	if (url.hostname === "ui.shadcn.com") {
		return `npx shadcn@latest add ${itemName}`;
	}
	return `npx shadcn@latest add ${itemUrl}`;
}
