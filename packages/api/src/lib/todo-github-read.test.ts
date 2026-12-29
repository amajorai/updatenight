import { describe, expect, it } from "bun:test";
import {
	doneItem,
	doneSearches,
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
		expect(done?.map(({ key }) => key)).toEqual(["PR_1", "I_1"]);
		expect(calls[0]?.url).toBe("https://api.github.com/user/583231");
		expect(calls[1]?.body).toContain("author:ada-now");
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
