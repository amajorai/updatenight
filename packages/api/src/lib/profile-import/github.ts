import type {
	ImportedProject,
	ProfileImportResult,
} from "@updatenight/types/profile-import";
import { z } from "zod";
import {
	FIELD_LIMITS,
	fieldsFrom,
	PROJECT_LIMITS,
	plainText,
	shortList,
	webAddress,
} from "./suggestions.ts";

/**
 * Suggestions from a public GitHub profile. Every call goes to
 * api.github.com with the site's own token for public data or none at all,
 * never with the member's sign-in token, so nothing private can come back.
 */

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 8000;
const MAX_PROJECTS = 12;
const MAX_LANGUAGES = 6;
const REPOS_PER_PAGE = 100;
const MAX_REPO_PAGES = 5;
const SOURCE = "GitHub";

/** A GitHub user name: letters, digits and single dashes, 39 at most. */
export const GITHUB_USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const ACCOUNT_ID = /^\d{1,20}$/;

/** What went wrong at GitHub, in words for the member. */
export class GithubImportError extends Error {
	readonly status: 404 | 502 | 503;
	constructor(status: 404 | 502 | 503, message: string) {
		super(message);
		this.name = "GithubImportError";
		this.status = status;
	}
}

const text = z.string().nullish();
const userSchema = z.object({
	bio: text,
	blog: text,
	html_url: z.string(),
	location: text,
	login: z.string(),
	name: text,
});
const repoSchema = z.object({
	archived: z.boolean().default(false),
	description: text,
	fork: z.boolean(),
	homepage: text,
	html_url: z.string(),
	language: text,
	license: z.unknown().optional(),
	name: z.string(),
	private: z.boolean(),
	stargazers_count: z.number().default(0),
	topics: z.array(z.string()).default([]),
});
type GithubUser = z.infer<typeof userSchema>;
type GithubRepo = z.infer<typeof repoSchema>;

const UNREADABLE = "GitHub did not answer. Try again in a moment.";

function askGithub(path: string, token?: string): Promise<Response> {
	return fetch(`${GITHUB_API}${path}`, {
		headers: {
			Accept: "application/vnd.github+json",
			"User-Agent": "UpdateNightBot/1.0",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		redirect: "error",
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
}

/** Only here does waiting help: any other 403 is a refusal. */
function isRateLimited({ headers, status }: Response): boolean {
	return (
		status === 429 ||
		(status === 403 &&
			(headers.get("x-ratelimit-remaining") === "0" ||
				headers.has("retry-after")))
	);
}

/** GitHub does not take the token: it ran out, or the account refuses it. */
function refusesToken(response: Response): boolean {
	return (
		response.status === 401 ||
		(response.status === 403 && !isRateLimited(response))
	);
}

async function readGithub<T>(path: string, schema: z.ZodType<T>): Promise<T> {
	const token = process.env.GITHUB_PUBLIC_TOKEN?.trim();
	let response: Response;
	let body: unknown;
	try {
		response = await askGithub(path, token);
		if (token && refusesToken(response)) {
			// The data is public, so GitHub also gives it without the token.
			response = await askGithub(path);
		}
		body = response.ok ? await response.json() : null;
	} catch {
		throw new GithubImportError(502, UNREADABLE);
	}
	if (response.status === 404) {
		throw new GithubImportError(
			404,
			"There is no public GitHub profile with that name."
		);
	}
	if (isRateLimited(response)) {
		throw new GithubImportError(
			503,
			"GitHub is busy with our requests. Try again in an hour."
		);
	}
	if (response.status === 403) {
		throw new GithubImportError(
			502,
			"GitHub does not let us read this profile. Fill in your profile yourself."
		);
	}
	const parsed = schema.safeParse(body);
	if (!parsed.success) {
		throw new GithubImportError(502, UNREADABLE);
	}
	return parsed.data;
}

/** A short bio is the headline, a longer one the about text. */
function profileFields(user: GithubUser, skills: string[]) {
	const bio = plainText(user.bio, FIELD_LIMITS.bio);
	const short = bio.length <= FIELD_LIMITS.headline;
	return fieldsFrom(SOURCE, {
		displayName: user.name || user.login,
		headline: short ? bio : null,
		bio: short ? null : bio,
		location: user.location,
		websiteUrl: webAddress(user.blog) ?? webAddress(user.html_url),
		skills: skills.join(", "),
	});
}

function projectFrom(repo: GithubRepo): ImportedProject {
	const demoUrl = webAddress(repo.homepage);
	return {
		category: repo.license ? "Open source" : "Software",
		...(demoUrl ? { demoUrl } : {}),
		description: plainText(repo.description, PROJECT_LIMITS.description),
		source: SOURCE,
		sourceUrl: repo.html_url,
		tagline: plainText(repo.description, PROJECT_LIMITS.tagline),
		tags: shortList(
			[...(repo.language ? [repo.language] : []), ...repo.topics],
			"tags"
		),
		title: plainText(repo.name, PROJECT_LIMITS.title),
		type: repo.license ? "open-source" : "app",
	};
}

/** The languages of the most repositories first. */
function languagesOf(repos: GithubRepo[]): string[] {
	const counts = new Map<string, number>();
	for (const { language } of repos) {
		if (language) {
			counts.set(language, (counts.get(language) ?? 0) + 1);
		}
	}
	return [...counts]
		.sort((a, b) => b[1] - a[1])
		.slice(0, MAX_LANGUAGES)
		.map(([language]) => language);
}

/** A typed user name gives profile text only: it proves nothing about who asks. */
export async function importTypedGithub(
	username: string
): Promise<ProfileImportResult> {
	const user = await readGithub(
		`/users/${encodeURIComponent(username)}`,
		userSchema
	);
	return { fields: profileFields(user, []), projects: [] };
}

/**
 * The public repositories of an account. GitHub can not sort them by stars,
 * so the popular ones may be on any page. When a later page fails, the
 * earlier ones are used.
 */
async function readRepos(login: string): Promise<GithubRepo[]> {
	const path = `/users/${encodeURIComponent(login)}/repos?type=owner&sort=pushed&per_page=${REPOS_PER_PAGE}`;
	const repos = await readGithub(path, z.array(repoSchema));
	let full = repos.length === REPOS_PER_PAGE;
	for (let page = 2; full && page <= MAX_REPO_PAGES; page += 1) {
		try {
			const more = await readGithub(
				`${path}&page=${page}`,
				z.array(repoSchema)
			);
			repos.push(...more);
			full = more.length === REPOS_PER_PAGE;
		} catch {
			break;
		}
	}
	return repos;
}

/** The account the member signs in with also gives its public repositories. */
export async function importLinkedGithub(
	accountId: string
): Promise<ProfileImportResult> {
	if (!ACCOUNT_ID.test(accountId)) {
		throw new GithubImportError(502, UNREADABLE);
	}
	const user = await readGithub(`/user/${accountId}`, userSchema);
	const all = await readRepos(user.login);
	const own = all.filter(
		(repo) => !(repo.private || repo.fork || repo.archived)
	);
	return {
		fields: profileFields(user, languagesOf(own)),
		projects: [...own]
			.sort((a, b) => b.stargazers_count - a.stargazers_count)
			.slice(0, MAX_PROJECTS)
			.map(projectFrom),
	};
}
