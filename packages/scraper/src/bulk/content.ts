import { isPublicRepo } from "@updatenight/types/github-visibility";
import { fetchPublicHtml } from "../component-libraries.ts";
import { errorMessage } from "../error-text.ts";
import {
	type GithubApiDeps,
	GithubApiRateLimitError,
	githubJson,
} from "./github-api.ts";
import {
	htmlToText,
	isDeadLinkError,
	looksParked,
	type PageMeta,
	readPageMeta,
} from "./page-text.ts";

const GITHUB_REPO_RE = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/;
const GITHUB_RESERVED = new Set([
	"orgs",
	"settings",
	"marketplace",
	"topics",
	"collections",
	"sponsors",
	"features",
	"apps",
	"login",
	"about",
]);
const README_LIMIT = 6000;
const PAGE_TEXT_LIMIT = 8000;
/** GitHub's message for a repo blocked or disabled for everyone. */
const REPO_BLOCKED_RE = /access blocked|has been disabled|access disabled/i;
/** The error of a GitHub link whose repo is not public. */
export const PRIVATE_REPO_ERROR = "private repository";

export interface GithubRepoInfo {
	archived: boolean;
	description?: string;
	fullName: string;
	homepage?: string;
	htmlUrl: string;
	language?: string;
	license?: string;
	stars?: number;
	topics: string[];
}

export type ContentState = "ok" | "dead" | "unreadable";

export interface SourceContent {
	/** Error text when the page could not be read. */
	error?: string;
	github?: GithubRepoInfo;
	/** Image to show for the entry: og:image or the GitHub social preview. */
	image?: string;
	meta: PageMeta;
	readme?: string;
	/**
	 * Set when the page could not be read for a reason that lifts by
	 * itself (the GitHub API rate limit): the row is put off, not failed.
	 */
	retryLater?: boolean;
	state: ContentState;
	text: string;
	/** The URL the content came from, after redirects. */
	url: string;
}

export interface ContentDeps extends GithubApiDeps {
	fetchHtml?: (url: string) => Promise<{ html: string; url: string }>;
}

export function githubRepoOf(
	url: string
): { owner: string; repo: string } | null {
	const match = GITHUB_REPO_RE.exec(url);
	if (!(match?.[1] && match[2]) || GITHUB_RESERVED.has(match[1])) {
		return null;
	}
	return { owner: match[1], repo: match[2] };
}

export function githubSocialPreview(owner: string, repo: string): string {
	return `https://opengraph.githubassets.com/1/${owner}/${repo}`;
}

function githubRepoInfo(
	data: Record<string, unknown>,
	owner: string,
	repo: string
): GithubRepoInfo {
	const fullName = String(data.full_name ?? `${owner}/${repo}`);
	const license = data.license as { name?: string } | null;
	const text = (value: unknown) =>
		typeof value === "string" && value ? value : undefined;
	const info: GithubRepoInfo = {
		fullName,
		htmlUrl: String(data.html_url ?? `https://github.com/${owner}/${repo}`),
		archived: data.archived === true,
		topics: Array.isArray(data.topics) ? data.topics.map(String) : [],
	};
	const optional: Partial<GithubRepoInfo> = {
		description: text(data.description),
		homepage: text(data.homepage),
		language: text(data.language),
		license: text(license?.name),
		stars:
			typeof data.stargazers_count === "number"
				? data.stargazers_count
				: undefined,
	};
	for (const [key, value] of Object.entries(optional)) {
		if (value !== undefined) {
			Object.assign(info, { [key]: value });
		}
	}
	return info;
}

function githubText(info: GithubRepoInfo, readme: string): string {
	const lines = [
		`Repository: ${info.fullName}`,
		info.description ? `Description: ${info.description}` : "",
		info.homepage ? `Homepage: ${info.homepage}` : "",
		info.topics.length ? `Topics: ${info.topics.join(", ")}` : "",
		info.language ? `Language: ${info.language}` : "",
		info.license ? `License: ${info.license}` : "",
		info.stars === undefined ? "" : `Stars: ${info.stars}`,
		info.archived ? "Archived: yes" : "",
		readme ? `\nREADME:\n${readme.slice(0, README_LIMIT)}` : "",
	].filter(Boolean);
	return lines.join("\n");
}

async function fetchGithubContent(
	owner: string,
	repo: string,
	deps: ContentDeps
): Promise<SourceContent> {
	const url = `https://github.com/${owner}/${repo}`;
	const repoAnswer = await githubJson(`/repos/${owner}/${repo}`, deps);
	const blocked =
		repoAnswer.status === 403 && REPO_BLOCKED_RE.test(repoAnswer.message ?? "");
	if ([404, 410, 451].includes(repoAnswer.status) || blocked) {
		return {
			state: "dead",
			text: "",
			meta: {},
			url,
			error: blocked
				? `GitHub API 403: ${repoAnswer.message}`
				: `GitHub API ${repoAnswer.status}`,
		};
	}
	if (!repoAnswer.body) {
		throw new Error(`GitHub API ${repoAnswer.status} for ${owner}/${repo}`);
	}
	const body = repoAnswer.body as Record<string, unknown>;
	// A private or internal repo is treated as a dead link: no README read,
	// none of its fields reach the model or the catalog.
	if (!isPublicRepo(body)) {
		return {
			state: "dead",
			text: "",
			meta: {},
			url,
			error: PRIVATE_REPO_ERROR,
		};
	}
	const info = githubRepoInfo(body, owner, repo);
	const [realOwner = owner, realRepo = repo] = info.fullName.split("/");

	let readme = "";
	const readmeAnswer = await githubJson(
		`/repos/${realOwner}/${realRepo}/readme`,
		deps
	).catch(() => ({ status: 0, body: null }));
	const encoded = (readmeAnswer.body as { content?: string } | null)?.content;
	if (encoded) {
		readme = Buffer.from(encoded, "base64").toString("utf8");
	}

	return {
		state: "ok",
		text: githubText(info, readme),
		meta: { title: info.fullName, description: info.description },
		github: info,
		readme,
		image: githubSocialPreview(realOwner, realRepo),
		url: info.htmlUrl,
	};
}

/**
 * Reads a shared link for the model. GitHub repos go through the GitHub
 * API; every other page goes through the hardened public fetch (public
 * hosts only, redirects re-checked, size and time capped). Never throws
 * for page problems: the state says what happened.
 */
export async function fetchSourceContent(
	url: string,
	deps: ContentDeps = {}
): Promise<SourceContent> {
	const repo = githubRepoOf(url);
	if (repo) {
		try {
			return await fetchGithubContent(repo.owner, repo.repo, deps);
		} catch (error) {
			return {
				state: "unreadable",
				text: "",
				meta: {},
				url,
				error: errorMessage(error),
				...(error instanceof GithubApiRateLimitError
					? { retryLater: true }
					: {}),
			};
		}
	}

	const fetchHtml = deps.fetchHtml ?? fetchPublicHtml;
	try {
		const page = await fetchHtml(url);
		const text = htmlToText(page.html, PAGE_TEXT_LIMIT);
		const meta = readPageMeta(page.html, page.url);
		if (looksParked(page.html, text)) {
			return {
				state: "dead",
				text: "",
				meta,
				url: page.url,
				error: "parked domain",
			};
		}
		return {
			state: "ok",
			text,
			meta,
			url: page.url,
			...(meta.image ? { image: meta.image } : {}),
		};
	} catch (error) {
		return {
			state: isDeadLinkError(error) ? "dead" : "unreadable",
			text: "",
			meta: {},
			url,
			error: errorMessage(error),
		};
	}
}
