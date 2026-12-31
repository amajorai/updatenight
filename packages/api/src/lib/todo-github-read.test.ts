import { describe, expect, it } from "bun:test";
import {
	doneItem,
	doneSearches,
	MAX_PAGES,
	type ResultNode,
	TodoGithubLimitError,
	todoGithubReader,
} from "./todo-github-read.ts";

const SINCE = new Date("2026-03-01T00:00:00.000Z");
const ME = "583231";
const REPO = { id: "R_1", isPrivate: false, nameWithOwner: "example/engine" };

function pull(fields: ResultNode = {}): ResultNode {
	return {
		__typename: "PullRequest",
		author: { databaseId: 583_231 },
		id: "PR_1",
		merged: true,
		mergedAt: "2026-03-02T08:00:00Z",
		repository: REPO,
		title: "Make the engine\nfaster",
		url: "https://github.com/example/engine/pull/7",
		...fields,
	};
}

function issue(closedBy: number, fields: ResultNode = {}): ResultNode {
	return {
		__typename: "Issue",
		closedAt: "2026-03-03T08:00:00Z",
		id: "I_1",
		repository: REPO,
		timelineItems: { nodes: [{ actor: { databaseId: closedBy } }] },
		title: "The engine stops",
		url: "https://github.com/example/engine/issues/8",
		...fields,
	};
}

describe("what counts as finished", () => {
	it("is a merged pull request of theirs", () => {
		expect(doneItem(pull(), ME, SINCE)).toEqual({
			doneAt: new Date("2026-03-02T08:00:00Z"),
			key: "PR_1",
			kind: "pull-request",
			repo: "example/engine",
			repoId: "R_1",
			title: "Make the engine faster",
			url: "https://github.com/example/engine/pull/7",
		});
		const other = pull({ author: { databaseId: 9 } });
		expect(doneItem(other, ME, SINCE)).toBeNull();
	});

	it("is an issue they closed, not one closed by somebody else", () => {
		expect(doneItem(issue(583_231), ME, SINCE)?.kind).toBe("issue");
		expect(doneItem(issue(9), ME, SINCE)).toBeNull();
	});

	it("is never in a repository that is not surely public", () => {
		const repository = { ...REPO, isPrivate: true };
		expect(doneItem(pull({ repository }), ME, SINCE)).toBeNull();
		const unknown = { id: "R_1", nameWithOwner: "example/engine" };
		expect(doneItem(pull({ repository: unknown }), ME, SINCE)).toBeNull();
	});

	it("is not from before the switch, and links only to GitHub", () => {
		const old = pull({ mergedAt: "2026-02-28T23:59:59Z" });
		expect(doneItem(old, ME, SINCE)).toBeNull();
		const elsewhere = pull({ url: "https://example.test/pull/7" });
		expect(doneItem(elsewhere, ME, SINCE)).toBeNull();
	});

	it("every search asks for public repositories only", () => {
		for (const search of Object.values(doneSearches("ada", SINCE))) {
			expect(search).toContain("is:public");
			expect(search).toContain(">=2026-03-01T00:00:00Z");
		}
	});
});

interface Call {
	body: string;
	url: string;
}

function reader(answers: Response[]) {
	const calls: Call[] = [];
	const fetcher = ((url: string, init?: RequestInit) => {
		calls.push({ body: String(init?.body ?? ""), url });
		const next = answers.shift();
		return next
			? Promise.resolve(next)
			: Promise.reject(new Error("no more answers"));
	}) as unknown as typeof fetch;
	return { calls, github: todoGithubReader("test-token", fetcher) };
}

describe("reading GitHub", () => {
	it("looks the login up by account id and returns each item once", async () => {
		const { calls, github } = reader([
			Response.json({ id: 583_231, login: "ada-now" }),
			Response.json({
				data: {
					assigned: { nodes: [issue(583_231)] },
					merged: { nodes: [pull(), null] },
					opened: { nodes: [issue(583_231)] },
					owned: { nodes: [] },
				},
			}),
		]);
		const done = await github.doneSince(ME, SINCE);
		expect(done?.items.map(({ key }) => key)).toEqual(["PR_1", "I_1"]);
		expect(calls[0]?.url).toBe("https://api.github.com/user/583231");
		expect(calls[1]?.body).toContain("author:ada-now");
		// The usual small run is one search request, and it is done.
		expect(calls).toHaveLength(2);
		expect(done?.readOnFrom).toBeNull();
	});

	it("skips a result it may not see and goes on after the last visible one", async () => {
		const updatedAt = "2026-03-02T09:00:00Z";
		const { calls, github } = reader([
			Response.json({ id: 583_231, login: "ada" }),
			Response.json({
				data: {
					merged: {
						nodes: [pull({ updatedAt }), null],
						pageInfo: { endCursor: "c1", hasNextPage: true },
					},
				},
				errors: [{ type: "FORBIDDEN" }],
			}),
			Response.json({ data: { merged: { nodes: [pull({ id: "PR_2" })] } } }),
		]);
		const done = await github.doneSince(ME, SINCE);
		expect(done?.items.map(({ key }) => key)).toEqual(["PR_1", "PR_2"]);
		expect(calls[2]?.body).toContain(`updated:>=${updatedAt}`);
	});

	it("still fails on any other error", async () => {
		const { github } = reader([
			Response.json({ id: 583_231, login: "ada" }),
			Response.json({ data: { merged: null }, errors: [{ type: "INTERNAL" }] }),
		]);
		await expect(github.doneSince(ME, SINCE)).rejects.toThrow("INTERNAL");
	});

	it("answers null for an account that is gone", async () => {
		const { github } = reader([new Response("", { status: 404 })]);
		expect(await github.doneSince(ME, SINCE)).toBeNull();
	});

	it("counts a repository it cannot see as not public", async () => {
		const { github } = reader([
			Response.json({
				data: {
					nodes: [
						{ id: "R_1", isPrivate: false },
						null,
						{ id: "R_3", isPrivate: true },
					],
				},
				errors: [{ type: "NOT_FOUND" }],
			}),
		]);
		const open = await github.publicRepos(["R_1", "R_2", "R_3"]);
		expect([...open]).toEqual(["R_1"]);
	});

	it("tells a rate limit from any other failure", async () => {
		const limited = reader([new Response("", { status: 429 })]);
		await expect(limited.github.publicRepos(["R_1"])).rejects.toBeInstanceOf(
			TodoGithubLimitError
		);
		const broken = reader([new Response("", { status: 502 })]);
		await expect(broken.github.publicRepos(["R_1"])).rejects.toThrow("502");
	});
});

const USER = () => Response.json({ id: 583_231, login: "ada" });

/** A page of merged pull requests; each changed at the time given. */
function page(changes: string[], next: string | null) {
	return {
		nodes: changes.map((updatedAt) =>
			pull({ id: `PR_${updatedAt}`, updatedAt })
		),
		pageInfo: { endCursor: next, hasNextPage: next !== null },
	};
}

const answer = (data: Record<string, unknown>) => Response.json({ data });

function variablesOf(call: Call | undefined): Record<string, string | null> {
	return JSON.parse(call?.body ?? "{}").variables;
}

describe("reading more than one page", () => {
	it("goes on at the last change, and asks only what has more", async () => {
		const { calls, github } = reader([
			USER(),
			answer({
				merged: page(["2026-03-02T09:00:00Z", "2026-03-02T10:00:00Z"], "c1"),
				opened: { nodes: [issue(583_231)], pageInfo: { hasNextPage: false } },
			}),
			answer({
				merged: page(["2026-03-02T10:00:00Z", "2026-03-02T11:00:00Z"], null),
			}),
		]);
		const done = await github.doneSince(ME, SINCE);
		expect(done?.items).toHaveLength(4);
		expect(done?.readOnFrom).toBeNull();
		expect(calls).toHaveLength(3);
		const first = variablesOf(calls[1]);
		expect(first.merged).toContain("sort:updated-asc");
		expect(first.merged).not.toContain("updated:>=");
		const second = variablesOf(calls[2]);
		expect(Object.keys(second)).toEqual(["merged", "mergedAfter"]);
		expect(second.merged).toContain("merged:>=2026-03-01T00:00:00Z");
		expect(second.merged).toContain("updated:>=2026-03-02T10:00:00Z");
		expect(second.mergedAfter).toBeNull();
	});

	it("stops at the limit and says where to go on", async () => {
		const hour = (at: number) =>
			`2026-03-02T${String(at).padStart(2, "0")}:00:00Z`;
		const { calls, github } = reader([
			USER(),
			...Array.from({ length: MAX_PAGES }, (_, index) =>
				answer({
					merged: page([hour(index + 1)], "more"),
					// This one is further, so the merged ones decide.
					opened: page([hour(index + 10)], "more"),
				})
			),
			USER(),
			answer({ merged: page([hour(MAX_PAGES), hour(20)], null) }),
		]);
		const done = await github.doneSince(ME, SINCE);
		expect(calls).toHaveLength(1 + MAX_PAGES);
		expect(done?.readOnFrom).toEqual(new Date(hour(MAX_PAGES)));
		const rest = await github.doneSince(ME, SINCE, done?.readOnFrom);
		expect(rest?.readOnFrom).toBeNull();
		expect(rest?.items.map(({ key }) => key)).toContain(`PR_${hour(20)}`);
		const { merged, owned } = variablesOf(calls.at(-1));
		for (const search of [merged, owned]) {
			expect(search).toContain(`updated:>=${hour(MAX_PAGES)}`);
			expect(search).toContain(">=2026-03-01T00:00:00Z");
		}
	});

	it("reads a second with more than a page to its end", async () => {
		const same = "2026-03-02T09:00:00Z";
		const full = Array.from({ length: MAX_PAGES + 1 }, (_, index) =>
			answer({ merged: page([same], `c${index + 1}`) })
		);
		const { calls, github } = reader([
			USER(),
			...full,
			answer({ merged: page(["2026-03-02T09:00:01Z"], "c9") }),
		]);
		const done = await github.doneSince(ME, SINCE);
		expect(calls).toHaveLength(MAX_PAGES + 3);
		expect(variablesOf(calls[2]).mergedAfter).toBeNull();
		expect(variablesOf(calls[3]).mergedAfter).toBe("c2");
		expect(done?.readOnFrom).toEqual(new Date("2026-03-02T09:00:01Z"));
	});
});
