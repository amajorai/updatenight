import { describe, expect, it } from "bun:test";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import {
	fetchGithubStars,
	GITHUB_STARS_RETRY_MS,
	runGithubStars,
} from "./github-stars.ts";

/**
 * GitHub API answers by "owner/repo": a star count, a star count with the
 * last push, or a status code.
 */
function fakeGithub(
	answers: Record<
		string,
		number | { status: number } | { pushed: string; stars: number }
	>
) {
	const calls: Array<{ auth: string | null; url: string }> = [];
	return {
		calls,
		fetch: (url: string, init: RequestInit) => {
			calls.push({ auth: new Headers(init.headers).get("authorization"), url });
			const [, , owner, repo] = new URL(url).pathname.split("/");
			const answer = answers[`${owner}/${repo}`];
			if (typeof answer === "number") {
				return Promise.resolve(Response.json({ stargazers_count: answer }));
			}
			if (answer && "stars" in answer) {
				return Promise.resolve(
					Response.json({
						pushed_at: answer.pushed,
						stargazers_count: answer.stars,
					})
				);
			}
			const status = answer?.status ?? 404;
			return Promise.resolve(
				new Response("{}", {
					status,
					headers:
						status === 403 ? { "x-ratelimit-remaining": "0" } : undefined,
				})
			);
		},
	};
}

const seed = () => [
	{
		_id: "ui",
		kind: "tool",
		slug: "acme-ui",
		status: "published",
		repoUrl: "https://github.com/acme/ui",
		github: { owner: "acme", repo: "ui", headSha: "a".repeat(40) },
	},
	{
		_id: "cli",
		kind: "tool",
		slug: "acme-cli",
		status: "published",
		repoUrl: "https://github.com/acme/cli",
	},
	{
		_id: "gone",
		kind: "mcp",
		slug: "gone",
		status: "published",
		repoUrl: "https://github.com/acme/gone",
		github: { owner: "acme", repo: "gone", stars: 9 },
	},
	{
		_id: "site",
		kind: "tool",
		slug: "site-only",
		status: "published",
		homepageUrl: "https://site.dev",
	},
	{
		_id: "draft",
		kind: "tool",
		slug: "draft",
		status: "draft",
		repoUrl: "https://github.com/acme/draft",
	},
];

describe("GitHub stars", () => {
	it("keeps the count, drops it for a gone repository, and keeps the watch fields", async () => {
		const Entry = new FakeEntryModel(seed());
		const github = fakeGithub({ "acme/ui": 8213, "acme/cli": 42 });
		const t0 = new Date("2026-12-04T00:00:00Z");
		const stats = await runGithubStars(Entry, {
			fetch: github.fetch,
			now: () => t0,
			token: "public-token",
		});

		expect(stats).toEqual({
			errors: 0,
			limited: false,
			read: 3,
			unavailable: 1,
			updated: 2,
		});
		expect(Entry.docs[0]?.github).toMatchObject({
			owner: "acme",
			repo: "ui",
			headSha: "a".repeat(40),
			stars: 8213,
			starsCheckedAt: t0,
		});
		expect(Entry.docs[1]?.github).toMatchObject({
			owner: "acme",
			repo: "cli",
			stars: 42,
		});
		expect(
			(Entry.docs[2]?.github as { stars?: number })?.stars
		).toBeUndefined();
		// Drafts and entries without a repository are never read.
		expect(Entry.docs[3]?.github).toBeUndefined();
		expect(Entry.docs[4]?.github).toBeUndefined();
		expect(github.calls.every((c) => c.auth === "token public-token")).toBe(
			true
		);

		// Within a day nothing is due.
		const soon = await runGithubStars(Entry, {
			fetch: github.fetch,
			now: () => new Date(t0.getTime() + 60 * 60 * 1000),
		});
		expect(soon.read).toBe(0);
	});

	it("keeps the day of the last push, and the old one when GitHub names none", async () => {
		const Entry = new FakeEntryModel(seed());
		const t0 = new Date("2026-12-04T00:00:00Z");
		await runGithubStars(Entry, {
			fetch: fakeGithub({
				"acme/ui": { pushed: "2026-12-01T08:30:00Z", stars: 8213 },
				"acme/cli": { pushed: "not a date", stars: 42 },
			}).fetch,
			now: () => t0,
		});
		expect(Entry.docs[0]?.github).toMatchObject({
			pushedAt: new Date("2026-12-01T08:30:00Z"),
			stars: 8213,
		});
		expect(
			(Entry.docs[1]?.github as { pushedAt?: Date })?.pushedAt
		).toBeUndefined();

		// A later answer without the date keeps the one already read.
		await runGithubStars(Entry, {
			fetch: fakeGithub({ "acme/ui": 8300, "acme/cli": 43 }).fetch,
			now: () => new Date(t0.getTime() + 25 * 60 * 60 * 1000),
		});
		expect(Entry.docs[0]?.github).toMatchObject({
			pushedAt: new Date("2026-12-01T08:30:00Z"),
			stars: 8300,
		});
	});

	it("stops at the rate limit and leaves the rest due", async () => {
		const Entry = new FakeEntryModel(seed());
		const stats = await runGithubStars(Entry, {
			fetch: fakeGithub({ "acme/ui": { status: 403 } }).fetch,
			now: () => new Date("2026-12-04T00:00:00Z"),
		});
		expect(stats.limited).toBe(true);
		expect(
			(Entry.docs[0]?.github as { starsCheckedAt?: Date })?.starsCheckedAt
		).toBeUndefined();
	});

	it("keeps an old count when GitHub fails", async () => {
		const result = await fetchGithubStars(
			{ owner: "acme", repo: "ui" },
			{ fetch: fakeGithub({ "acme/ui": { status: 502 } }).fetch }
		);
		expect(result).toEqual({ reason: "GitHub answered 502", status: "error" });
	});

	it("reads an entry again after an hour when GitHub failed, not after a day", async () => {
		const Entry = new FakeEntryModel(seed());
		const t0 = new Date("2026-12-04T00:00:00Z");
		await runGithubStars(Entry, {
			fetch: fakeGithub({ "acme/ui": { status: 502 }, "acme/cli": 42 }).fetch,
			now: () => t0,
		});
		const retry = async (ms: number) =>
			await runGithubStars(Entry, {
				fetch: fakeGithub({ "acme/ui": 8213 }).fetch,
				now: () => new Date(t0.getTime() + ms),
			});
		expect((await retry(GITHUB_STARS_RETRY_MS - 1)).read).toBe(0);
		// Only the entry that failed is due; the others keep their day.
		expect(await retry(GITHUB_STARS_RETRY_MS)).toMatchObject({
			read: 1,
			updated: 1,
		});
		expect(Entry.docs[0]?.github).toMatchObject({ stars: 8213 });
	});

	it("waits the full day after an answer that will not change", async () => {
		const result = await fetchGithubStars(
			{ owner: "acme", repo: "ui" },
			{ fetch: fakeGithub({ "acme/ui": { status: 422 } }).fetch }
		);
		expect(result).toEqual({
			lasting: true,
			reason: "GitHub answered 422",
			status: "error",
		});
	});

	it("stops and marks nothing as read when GitHub refuses the token", async () => {
		const many = Array.from({ length: 12 }, (_, index) => ({
			_id: `e${index}`,
			kind: "tool",
			slug: `e${index}`,
			status: "published",
			repoUrl: `https://github.com/acme/e${index}`,
		}));
		const Entry = new FakeEntryModel(many);
		const lines: string[] = [];
		let calls = 0;
		const stats = await runGithubStars(Entry, {
			fetch: () => {
				calls++;
				return Promise.resolve(new Response("{}", { status: 401 }));
			},
			log: (line) => lines.push(line),
			now: () => new Date("2026-12-04T00:00:00Z"),
			token: "expired",
		});
		// The reads already on their way end; no new one starts.
		expect(calls).toBeLessThanOrEqual(4);
		expect(stats.errors).toBe(calls);
		expect(stats.updated).toBe(0);
		expect(Entry.docs.every((doc) => doc.github === undefined)).toBe(true);
		expect(lines.filter((line) => line.includes("401"))).toHaveLength(1);
	});

	it("takes 403 with Retry-After as the rate limit", async () => {
		const result = await fetchGithubStars(
			{ owner: "acme", repo: "ui" },
			{
				fetch: () =>
					Promise.resolve(
						new Response("{}", {
							status: 403,
							headers: { "retry-after": "60", "x-ratelimit-remaining": "4000" },
						})
					),
			}
		);
		expect(result).toEqual({ status: "limited" });
	});
});
