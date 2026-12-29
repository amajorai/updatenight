import {
	normalizeTodoText,
	TODO_MAX_LENGTH,
	type TodoGithubKind,
} from "@updatenight/types/todos";

/**
 * What the todo import reads from GitHub: the issues a person closed and the
 * pull requests of theirs that were merged, in public repositories only.
 * The token can read public repositories and nothing else, every search says
 * `is:public`, and each answer is checked again before it counts.
 */

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 15_000;
/** Newest results of each search. One run looks back a few hours. */
const PER_SEARCH = 50;
/** Repositories GitHub looks up in one request. */
const REPOS_PER_REQUEST = 100;
const LOGIN = /^[A-Za-z0-9_-]{1,64}$/;
const ISSUE_URL = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:issues|pull)\/\d+$/;

/** GitHub asked to slow down: the run stops and goes on later. */
export class TodoGithubLimitError extends Error {
	constructor() {
		super("GitHub rate limit reached");
		this.name = "TodoGithubLimitError";
	}
}

export interface GithubDone {
	doneAt: Date;
	/** GitHub's own id of the issue or pull request. */
	key: string;
	kind: TodoGithubKind;
	/** "owner/name", as GitHub shows it. */
	repo: string;
	repoId: string;
	title: string;
	url: string;
}

export interface TodoGithubReader {
	/** Finished since then; null when the GitHub account is gone. */
	doneSince: (githubId: string, since: Date) => Promise<GithubDone[] | null>;
	/** Which of these repositories are public right now. */
	publicRepos: (repoIds: string[]) => Promise<Set<string>>;
}

interface RepoNode {
	id?: string;
	isPrivate?: boolean;
	nameWithOwner?: string;
}

interface PersonNode {
	databaseId?: number | null;
}

export interface ResultNode {
	__typename?: string;
	author?: PersonNode | null;
	closedAt?: string | null;
	id?: string;
	merged?: boolean;
	mergedAt?: string | null;
	repository?: RepoNode | null;
	timelineItems?: { nodes?: ({ actor?: PersonNode | null } | null)[] | null };
	title?: string;
	url?: string;
}

const REPO_FIELDS = "repository { id isPrivate nameWithOwner }";

// Issues opened by them, assigned to them, or in their own repositories; the
// last ClosedEvent then says whether they are the one who closed it.
const DONE_QUERY = `query ($merged: String!, $opened: String!, $assigned: String!, $owned: String!) {
	merged: search(type: ISSUE, query: $merged, first: ${PER_SEARCH}) {
		nodes { __typename ... on PullRequest {
			id title url merged mergedAt author { ... on User { databaseId } } ${REPO_FIELDS}
		} }
	}
	opened: search(type: ISSUE, query: $opened, first: ${PER_SEARCH}) { ...Issues }
	assigned: search(type: ISSUE, query: $assigned, first: ${PER_SEARCH}) { ...Issues }
	owned: search(type: ISSUE, query: $owned, first: ${PER_SEARCH}) { ...Issues }
}
fragment Issues on SearchResultItemConnection {
	nodes { __typename ... on Issue {
		id title url closedAt ${REPO_FIELDS}
		timelineItems(last: 1, itemTypes: [CLOSED_EVENT]) {
			nodes { ... on ClosedEvent { actor { ... on User { databaseId } } } }
		}
	} }
}`;

const REPOS_QUERY = `query ($ids: [ID!]!) {
	nodes(ids: $ids) { ... on Repository { id isPrivate } }
}`;

/** The searches of one person, by their login of right now. */
export function doneSearches(login: string, since: Date) {
	const from = `${since.toISOString().slice(0, 19)}Z`;
	const closed = `is:issue is:closed reason:completed is:public closed:>=${from} sort:updated-desc`;
	return {
		assigned: `${closed} assignee:${login}`,
		merged: `is:pr is:merged is:public merged:>=${from} author:${login} sort:updated-desc`,
		opened: `${closed} author:${login}`,
		owned: `${closed} user:${login}`,
	};
}

/**
 * One search result as a finished item, or null when it does not count: not
 * public, not in time, or not done by this person. An issue counts for the
 * person who closed it, so nobody can put a title on somebody else's list.
 */
export function doneItem(
	node: ResultNode | null,
	githubId: string,
	since: Date
): GithubDone | null {
	const isPull = node?.__typename === "PullRequest";
	const repo = node?.repository;
	if (!(node?.id && repo?.id && repo.nameWithOwner)) {
		return null;
	}
	if (repo.isPrivate !== false || !ISSUE_URL.test(node.url ?? "")) {
		return null;
	}
	const person = isPull
		? node.author
		: node.timelineItems?.nodes?.at(-1)?.actor;
	if (String(person?.databaseId ?? "") !== githubId) {
		return null;
	}
	const doneAt = new Date((isPull ? node.mergedAt : node.closedAt) ?? "");
	const title = normalizeTodoText(node.title ?? "").slice(0, TODO_MAX_LENGTH);
	if (!title || Number.isNaN(doneAt.getTime()) || doneAt < since) {
		return null;
	}
	return {
		doneAt,
		key: node.id,
		kind: isPull ? "pull-request" : "issue",
		repo: repo.nameWithOwner,
		repoId: repo.id,
		title,
		url: node.url ?? "",
	};
}

interface GraphqlAnswer {
	data?: Record<string, unknown> | null;
	errors?: { message?: string; type?: string }[];
}

/** Errors that only mean "you cannot see this one". */
const NOT_VISIBLE = new Set(["FORBIDDEN", "NOT_FOUND"]);

/** Reads GitHub with the public-only token. */
export function todoGithubReader(
	token: string,
	fetcher: typeof fetch = fetch
): TodoGithubReader {
	async function request(path: string, init?: RequestInit) {
		const response = await fetcher(`${GITHUB_API}${path}`, {
			...init,
			headers: {
				Accept: "application/vnd.github+json",
				Authorization: `Bearer ${token}`,
				"User-Agent": "UpdateNightBot/1.0",
			},
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const { headers, status } = response;
		if (
			status === 429 ||
			(status === 403 &&
				(headers.get("x-ratelimit-remaining") === "0" ||
					headers.has("retry-after")))
		) {
			throw new TodoGithubLimitError();
		}
		return response;
	}

	async function graphql(
		query: string,
		variables: Record<string, unknown>,
		partial = false
	): Promise<Record<string, unknown>> {
		const response = await request("/graphql", {
			body: JSON.stringify({ query, variables }),
			method: "POST",
		});
		if (!response.ok) {
			throw new Error(`GitHub answered ${response.status}`);
		}
		const { data, errors = [] } = (await response.json()) as GraphqlAnswer;
		if (errors.some((error) => error.type === "RATE_LIMITED")) {
			throw new TodoGithubLimitError();
		}
		const failed = errors.find(
			(error) => !(partial && NOT_VISIBLE.has(error.type ?? ""))
		);
		if (failed || !data) {
			throw new Error(`GitHub query failed: ${failed?.type ?? "no data"}`);
		}
		return data;
	}

	/** The login of an account id right now, null when the account is gone. */
	async function loginOf(githubId: string): Promise<string | null> {
		const response = await request(`/user/${encodeURIComponent(githubId)}`);
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			throw new Error(`GitHub answered ${response.status}`);
		}
		const user = (await response.json()) as { id?: number; login?: string };
		return String(user.id) === githubId && LOGIN.test(user.login ?? "")
			? (user.login ?? null)
			: null;
	}

	return {
		async doneSince(githubId, since) {
			const login = await loginOf(githubId);
			if (!login) {
				return null;
			}
			const data = await graphql(DONE_QUERY, doneSearches(login, since));
			const found = new Map<string, GithubDone>();
			for (const search of ["merged", "opened", "assigned", "owned"]) {
				const { nodes } = (data[search] ?? {}) as {
					nodes?: (ResultNode | null)[];
				};
				for (const node of nodes ?? []) {
					const item = doneItem(node, githubId, since);
					if (item) {
						found.set(item.key, item);
					}
				}
			}
			return [...found.values()];
		},
		async publicRepos(repoIds) {
			const open = new Set<string>();
			for (let at = 0; at < repoIds.length; at += REPOS_PER_REQUEST) {
				const ids = repoIds.slice(at, at + REPOS_PER_REQUEST);
				const { nodes } = (await graphql(REPOS_QUERY, { ids }, true)) as {
					nodes?: (RepoNode | null)[];
				};
				// The answers come in the order asked; GitHub may answer an older
				// id in its new form, so the place counts, not the id.
				for (const [index, id] of ids.entries()) {
					if (nodes?.[index]?.isPrivate === false) {
						open.add(id);
					}
				}
			}
			return open;
		},
	};
}
