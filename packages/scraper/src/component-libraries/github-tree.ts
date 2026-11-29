/**
 * Source 4 of component discovery: the file tree of the GitHub repository,
 * read with one unauthenticated (or token) call to the GitHub API.
 */
import {
	isSkippedComponentSlug,
	nameFromSlug,
	toComponentSlug,
} from "./names.ts";

const GITHUB_REPO_PATH_RE =
	/^\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:\/.*)?$/;
const GIT_SUFFIX_RE = /\.git$/;
const URL_LIST_SEPARATOR_RE = /[\s,]+/;
const RESERVED_OWNERS = new Set([
	"about",
	"apps",
	"collections",
	"features",
	"login",
	"marketplace",
	"orgs",
	"settings",
	"sponsors",
	"topics",
]);
const COMPONENT_FILE_RE = /\.(tsx|jsx|vue|svelte)$/;
const PACKAGE_COMPONENT_FILE_RE = /\.(tsx|jsx|ts|js|vue|svelte)$/;
const STORY_OR_TEST_RE = /\.(stories|story|test|spec)\.[a-z]+$/;

export interface GithubRepoRef {
	owner: string;
	repo: string;
}

/** Owner and repository of a `https://github.com/{owner}/{repo}` URL. */
export function parseGithubRepoUrl(
	value: string | undefined
): GithubRepoRef | undefined {
	// Some catalog rows hold a list ("https://github.com/a/b, https://...");
	// the first URL is the repository.
	const first = value?.trim().split(URL_LIST_SEPARATOR_RE)[0];
	if (!first) {
		return;
	}
	let url: URL;
	try {
		url = new URL(first);
	} catch {
		return;
	}
	if (
		url.protocol !== "https:" ||
		!(url.hostname === "github.com" || url.hostname === "www.github.com")
	) {
		return;
	}
	const match = GITHUB_REPO_PATH_RE.exec(url.pathname);
	const owner = match?.[1];
	const repo = match?.[2]?.replace(GIT_SUFFIX_RE, "");
	if (
		!(owner && repo) ||
		RESERVED_OWNERS.has(owner.toLowerCase()) ||
		repo === "." ||
		repo === ".."
	) {
		return;
	}
	return { owner, repo };
}

export function githubTreeUrl(ref: GithubRepoRef): string {
	return `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/trees/HEAD?recursive=1`;
}

interface TreeItem {
	path: string;
	type: string;
}

function componentNameFromPath(item: TreeItem): string | undefined {
	const parts = item.path.split("/");
	const last = parts.at(-1) ?? "";
	if (item.type === "blob" && STORY_OR_TEST_RE.test(last)) {
		return;
	}
	// registry/**/ui/<name>.tsx
	if (
		item.type === "blob" &&
		parts[0] === "registry" &&
		parts.length >= 3 &&
		parts.at(-2) === "ui" &&
		COMPONENT_FILE_RE.test(last)
	) {
		return last.replace(COMPONENT_FILE_RE, "");
	}
	// components/ui/<name>.tsx and src/components/ui/<name>.tsx
	const uiPath =
		(parts.length === 3 && parts[0] === "components" && parts[1] === "ui") ||
		(parts.length === 4 &&
			parts[0] === "src" &&
			parts[1] === "components" &&
			parts[2] === "ui");
	if (item.type === "blob" && uiPath && COMPONENT_FILE_RE.test(last)) {
		return last.replace(COMPONENT_FILE_RE, "");
	}
	// packages/<package>/src/components/<name>(.tsx or a folder)
	if (
		parts.length === 5 &&
		parts[0] === "packages" &&
		parts[2] === "src" &&
		parts[3] === "components"
	) {
		if (item.type === "tree") {
			return last;
		}
		if (item.type === "blob" && PACKAGE_COMPONENT_FILE_RE.test(last)) {
			return last.replace(PACKAGE_COMPONENT_FILE_RE, "");
		}
	}
	return;
}

export interface TreeComponent {
	name: string;
	path: string;
	slug: string;
}

/**
 * Component files in a `git/trees?recursive=1` answer, named from their
 * file or folder names. Returns undefined when the answer is not a tree.
 */
export function parseGithubTree(
	textValue: string,
	maxComponents: number
): { components: TreeComponent[]; truncated: boolean } | undefined {
	let data: unknown;
	try {
		data = JSON.parse(textValue);
	} catch {
		return;
	}
	const tree = (data as { tree?: unknown } | null)?.tree;
	if (!Array.isArray(tree)) {
		return;
	}
	const components = new Map<string, TreeComponent>();
	for (const raw of tree) {
		const item = raw as Partial<TreeItem> | null;
		if (
			!(item && typeof item.path === "string" && typeof item.type === "string")
		) {
			continue;
		}
		const rawName = componentNameFromPath(item as TreeItem);
		const slug = rawName ? toComponentSlug(rawName) : undefined;
		if (!slug || isSkippedComponentSlug(slug) || components.has(slug)) {
			continue;
		}
		components.set(slug, { name: nameFromSlug(slug), path: item.path, slug });
		if (components.size >= maxComponents) {
			break;
		}
	}
	return {
		components: [...components.values()],
		truncated: (data as { truncated?: unknown }).truncated === true,
	};
}
