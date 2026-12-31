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
/** Results of each search in one request. One request is enough most times. */
const PER_SEARCH = 50;
/**
 * Requests for one person in one run. The token's hourly limit is shared by
 * all members, so a long backlog is spread over several runs.
 */
export const MAX_PAGES = 5;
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

export interface DoneRead {
	items: GithubDone[];
	/** Set when the limit was reached: the next run reads on from here. */
	readOnFrom: Date | null;
}

export interface TodoGithubReader {
	/**
	 * Finished since then, null when the GitHub account is gone. Pass the
	 * `readOnFrom` of the last run to go on where that one stopped.
	 */
	doneSince: (
		githubId: string,
		since: Date,
		readOnFrom?: Date | null
	) => Promise<DoneRead | null>;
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
	updatedAt?: string;
	url?: string;
}

const REPO_FIELDS = "repository { id isPrivate nameWithOwner }";

const PULL_FIELDS = `... on PullRequest {
	id title url updatedAt merged mergedAt
	author { ... on User { databaseId } } ${REPO_FIELDS}
}`;
// The last ClosedEvent says whether they are the one who closed it.
const ISSUE_FIELDS = `... on Issue {
	id title url updatedAt closedAt ${REPO_FIELDS}
	timelineItems(last: 1, itemTypes: [CLOSED_EVENT]) {
		nodes { ... on ClosedEvent { actor { ... on User { databaseId } } } }
	}
}`;

/** Issues opened by them, assigned to them, or in their own repositories. */
const SEARCHES = ["merged", "opened", "assigned", "owned"] as const;
type SearchName = (typeof SEARCHES)[number];

/** One request with these searches side by side. */
function doneQuery(names: SearchName[]): string {
	const inputs = names.map(
		(name) => `$${name}: String!, $${name}After: String`
	);
	const searches = names.map(
		(name) => `${name}: search(
		type: ISSUE, query: $${name}, first: ${PER_SEARCH}, after: $${name}After
	) {
		pageInfo { hasNextPage endCursor }
		nodes { __typename ${name === "merged" ? PULL_FIELDS : ISSUE_FIELDS} }
	}`
	);
	return `query (${inputs.join(", ")}) {\n${searches.join("\n")}\n}`;
}

const REPOS_QUERY = `query ($ids: [ID!]!) {
	nodes(ids: $ids) { ... on Repository { id isPrivate } }
}`;

/** A time the way GitHub's search wants it, in whole seconds. */
const searchTime = (at: Date) => `${at.toISOString().slice(0, 19)}Z`;

/**
 * The searches of one person, by their login of right now. The one changed
 * longest ago comes first, so a run that stops half way has read everything
 * up to one moment, and what changes meanwhile only moves behind it.
 */
export function doneSearches(login: string, since: Date) {
	const from = searchTime(since);
	const closed = `is:issue is:closed reason:completed is:public closed:>=${from} sort:updated-asc`;
	return {
		assigned: `${closed} assignee:${login}`,
		merged: `is:pr is:merged is:public merged:>=${from} author:${login} sort:updated-asc`,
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

interface SearchPage {
	nodes?: (ResultNode | null)[] | null;
	pageInfo?: { endCursor?: string | null; hasNextPage?: boolean } | null;
}

/** How far one search is. */
interface Place {
	/** Only set inside one second that has more results than a page. */
	after: string | null;
	from: Date | null;
	name: SearchName;
}

/**
 * Where a search goes on after this page, null when it is done. It starts
 * again at the last change it saw instead of counting on: an item that
 * changes meanwhile leaves its place, and a count would then skip another.
 */
function nextPlace(place: Place, page: SearchPage): Place | null {
	const { endCursor, hasNextPage } = page.pageInfo ?? {};
	if (!hasNextPage) {
		return null;
	}
	// The last one can be hidden from the token, and then has no date.
	const visible = page.nodes?.findLast((node) => node?.updatedAt);
	const last = new Date(visible?.updatedAt ?? "");
	if (last.getTime() > (place.from?.getTime() ?? 0)) {
		return { after: null, from: last, name: place.name };
	}
	return endCursor ? { ...place, after: endCursor } : null;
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
		async doneSince(githubId, since, readOnFrom = null) {
			const login = await loginOf(githubId);
			if (!login) {
				return null;
			}
			const searches = doneSearches(login, since);
			const found = new Map<string, GithubDone>();
			let places: Place[] = SEARCHES.map((name) => ({
				after: null,
				from: readOnFrom,
				name,
			}));
			for (let page = 1; places.length > 0; page += 1) {
				// Past the limit only a second that is half read is finished, because
				// the next run can start at a second and not inside one.
				const asked =
					page > MAX_PAGES ? places.filter(({ after }) => after) : places;
				if (asked.length === 0) {
					break;
				}
				const variables: Record<string, string | null> = {};
				for (const { after, from, name } of asked) {
					const changed = from ? ` updated:>=${searchTime(from)}` : "";
					variables[name] = `${searches[name]}${changed}`;
					variables[`${name}After`] = after;
				}
				const data = await graphql(
					doneQuery(asked.map(({ name }) => name)),
					variables,
					// One hidden result must not stop the others.
					true
				);
				places = places.flatMap((place) => {
					if (!asked.includes(place)) {
						return [place];
					}
					const answer = (data[place.name] ?? {}) as SearchPage;
					for (const node of answer.nodes ?? []) {
						const item = doneItem(node, githubId, since);
						if (item) {
							found.set(item.key, item);
						}
					}
					return nextPlace(place, answer) ?? [];
				});
			}
			const left = places.map(({ from }) => (from ?? since).getTime());
			return {
				items: [...found.values()],
				readOnFrom: left.length > 0 ? new Date(Math.min(...left)) : null,
			};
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
