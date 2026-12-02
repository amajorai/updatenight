import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./cli.ts";
import { EntryIndex } from "./entry-index.ts";
import {
	fetchStarredItems,
	filterStarShares,
	type GithubFetchDeps,
	GithubRateLimitError,
	type GithubStarredItem,
	isValidGithubLogin,
	parseStarredItems,
	resolveStarsUser,
} from "./github-stars-source.ts";
import { collectShares, GITHUB_STARS_CHANNEL } from "./shares.ts";

function star(
	name: string,
	overrides: Partial<GithubStarredItem["repo"]> = {},
	starredAt = "2024-05-01T10:00:00Z"
): GithubStarredItem {
	return {
		starred_at: starredAt,
		repo: {
			full_name: name,
			html_url: `https://github.com/${name}`,
			description: `${name} does useful things. See https://docs.example.com`,
			homepage: "https://acme.dev",
			language: "TypeScript",
			stargazers_count: 1234,
			topics: ["cli", "ai"],
			pushed_at: "2026-10-01T00:00:00Z",
			archived: false,
			fork: false,
			private: false,
			visibility: "public",
			...overrides,
		},
	};
}

describe("parseStarredItems", () => {
	test("makes one github-stars message per star with one embed", () => {
		const parsed = parseStarredItems([star("acme/tool")]);
		expect(parsed.archived).toBe(0);
		expect(parsed.messages).toHaveLength(1);
		const message = parsed.messages[0];
		expect(message).toMatchObject({
			kind: "github",
			id: "star:acme/tool",
			channelName: GITHUB_STARS_CHANNEL,
			onlyUrl: "https://github.com/acme/tool",
		});
		expect(message?.date.toISOString()).toBe("2024-05-01T10:00:00.000Z");
		expect(message?.text.split("\n")[0]).toBe(
			"Starred on GitHub by the curator"
		);
		for (const part of [
			"Topics: cli, ai",
			"Language: TypeScript",
			"Stars: 1234",
			"Homepage: https://acme.dev",
			"Last push: 2026-10-01",
		]) {
			expect(message?.text).toContain(part);
		}
		expect(message?.embeds).toEqual([
			{
				title: "acme/tool",
				description:
					"acme/tool does useful things. See https://docs.example.com",
				siteName: "GitHub",
				url: "https://github.com/acme/tool",
			},
		]);
	});

	test("counts archived repos apart and drops broken items", () => {
		const parsed = parseStarredItems([
			star("old/thing", { archived: true }),
			star("acme/tool"),
			{ starred_at: "2024-01-01T00:00:00Z" } as unknown as GithubStarredItem,
		]);
		expect(parsed.archived).toBe(1);
		expect(parsed.messages.map((message) => message.id)).toEqual([
			"star:acme/tool",
		]);
	});

	test("a private or internal repo is dropped before anything reads it, and a missing flag counts as private", () => {
		const { private: _flag, ...unflagged } = star("no/flag").repo;
		const parsed = parseStarredItems([
			star("acme/tool"),
			star("Owner/Secret", {
				private: true,
				visibility: "private",
				description: "secret plans",
			}),
			star("corp/internal", { visibility: "internal" }),
			{ starred_at: "2024-05-01T10:00:00Z", repo: unflagged },
			star("old/private", { private: true, archived: true }),
		]);
		expect(parsed.messages.map((message) => message.id)).toEqual([
			"star:acme/tool",
		]);
		expect(parsed.privateUrls).toEqual([
			"https://github.com/owner/secret",
			"https://github.com/corp/internal",
			"https://github.com/no/flag",
			"https://github.com/old/private",
		]);
		// A private repo is not counted as archived either: it is gone first.
		expect(parsed.archived).toBe(0);
		const text = JSON.stringify(parsed.messages);
		for (const hidden of ["secret", "internal", "no/flag", "old/private"]) {
			expect(text.toLowerCase()).not.toContain(hidden);
		}
	});

	test("a star becomes exactly one share: no row for the homepage or description links", () => {
		const shares = collectShares(
			parseStarredItems([star("Acme/Tool")]).messages
		);
		expect(shares).toHaveLength(1);
		expect(shares[0]?.kind).toBe("github");
		expect(shares[0]?.url).toBe("https://github.com/acme/tool");
		expect(shares[0]?.payload.channelName).toBe(GITHUB_STARS_CHANNEL);
		expect(shares[0]?.payload.embeds).toHaveLength(1);
	});
});

describe("GitHub logins", () => {
	test("accepts real logins and rejects anything else", () => {
		for (const login of [
			"jiaweing",
			"a",
			"octo-cat",
			"A1-b2",
			"x".repeat(39),
		]) {
			expect(isValidGithubLogin(login)).toBe(true);
		}
		for (const login of [
			"",
			"-lead",
			"trail-",
			"dou--ble",
			"x".repeat(40),
			"has space",
			"../etc",
			"user/repo",
			"user?x=1",
		]) {
			expect(isValidGithubLogin(login)).toBe(false);
		}
	});

	test("the flag wins over the env value; neither is an error", () => {
		expect(resolveStarsUser("flag-user", "env-user")).toBe("flag-user");
		expect(resolveStarsUser(undefined, "env-user")).toBe("env-user");
		expect(() => resolveStarsUser(undefined, undefined)).toThrow(
			"No GitHub user"
		);
		expect(() => resolveStarsUser(undefined, "  ")).toThrow("No GitHub user");
		expect(() => resolveStarsUser("bad/login", undefined)).toThrow(
			"not a valid GitHub login"
		);
	});
});

function fakeGithub(
	pages: GithubStarredItem[][],
	options: { limitOnPage?: number; status?: number } = {}
) {
	const calls: Array<{
		auth: string | null;
		accept: string | null;
		url: string;
	}> = [];
	const deps: GithubFetchDeps = {
		fetch: (url, init) => {
			const headers = new Headers(init.headers);
			calls.push({
				url,
				auth: headers.get("authorization"),
				accept: headers.get("accept"),
			});
			const pageNumber = Number(new URL(url).searchParams.get("page") ?? "1");
			if (options.limitOnPage === pageNumber) {
				return Promise.resolve(
					new Response("{}", {
						status: 403,
						headers: {
							"x-ratelimit-remaining": "0",
							"x-ratelimit-reset": "1893456000",
						},
					})
				);
			}
			if (options.status) {
				return Promise.resolve(new Response("{}", { status: options.status }));
			}
			const headersOut: Record<string, string> = {};
			if (pageNumber < pages.length) {
				headersOut.link = `<https://api.github.com/user/1/starred?per_page=100&page=${pageNumber + 1}>; rel="next", <https://api.github.com/user/1/starred?per_page=100&page=${pages.length}>; rel="last"`;
			}
			return Promise.resolve(
				Response.json(pages[pageNumber - 1] ?? [], { headers: headersOut })
			);
		},
	};
	return { calls, deps };
}

describe("fetchStarredItems", () => {
	test("reads every page with the star media type, without a token", async () => {
		const { calls, deps } = fakeGithub([
			[star("a/one"), star("a/two")],
			[star("a/three")],
		]);
		const items = await fetchStarredItems("jiaweing", deps);
		expect(items.map((item) => item.repo.full_name)).toEqual([
			"a/one",
			"a/two",
			"a/three",
		]);
		expect(calls).toHaveLength(2);
		expect(calls[0]?.url).toBe(
			"https://api.github.com/users/jiaweing/starred?per_page=100"
		);
		expect(calls[0]?.accept).toBe("application/vnd.github.star+json");
		expect(calls[0]?.auth).toBeNull();
	});

	test("sends the token as a bearer header when set", async () => {
		const { calls, deps } = fakeGithub([[star("a/one")]]);
		await fetchStarredItems("jiaweing", { ...deps, token: "fixture-token" });
		expect(calls[0]?.auth).toBe("Bearer fixture-token");
	});

	test("a rate limit throws a clear error instead of a partial list", async () => {
		const { deps } = fakeGithub([[star("a/one")], [star("a/two")]], {
			limitOnPage: 2,
		});
		const error = await fetchStarredItems("jiaweing", deps).catch(
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(GithubRateLimitError);
		expect((error as Error).message).toContain("rate limit");
		expect((error as Error).message).toContain("Nothing was stored");
	});

	test("another error status throws", async () => {
		const { deps } = fakeGithub([[]], { status: 404 });
		await expect(fetchStarredItems("nobody-here", deps)).rejects.toThrow(
			"GitHub stars API error 404"
		);
	});

	test("never puts an invalid login into a URL", async () => {
		const { calls, deps } = fakeGithub([[]]);
		await expect(fetchStarredItems("../orgs/x", deps)).rejects.toThrow(
			"Not a valid GitHub login"
		);
		expect(calls).toHaveLength(0);
	});
});

describe("filterStarShares", () => {
	const shares = collectShares(
		parseStarredItems([
			star("fresh/tool"),
			star("chat/shared"),
			star("in/catalog"),
			star("old/import"),
			star("again/star"),
		]).messages
	);
	const entries = EntryIndex.fromEntries([
		{
			_id: "e1",
			repoUrl: "https://github.com/In/Catalog/",
			status: "published",
			aiProcessed: true,
		},
	]);

	test("skips stars the chat scrape or the catalog already holds, each group counted", () => {
		const { counts, kept } = filterStarShares(shares, {
			starUrls: new Set(),
			chatUrls: new Set(["https://github.com/chat/shared"]),
			legacyUrls: new Set(["https://github.com/old/import"]),
			entries,
		});
		expect(counts).toEqual({
			skippedShared: 1,
			skippedCatalog: 1,
			skippedLegacy: 1,
		});
		expect(kept.map((share) => share.url)).toEqual([
			"https://github.com/fresh/tool",
			"https://github.com/again/star",
		]);
	});

	test("a star that already has its own row always passes, so a rerun is idempotent", () => {
		const { counts, kept } = filterStarShares(shares, {
			starUrls: new Set(["https://github.com/in/catalog"]),
			chatUrls: new Set(),
			legacyUrls: new Set(),
			entries,
		});
		expect(counts.skippedCatalog).toBe(0);
		expect(kept).toHaveLength(5);
	});
});

describe("CLI args for the stars source", () => {
	test("--source github --user", () => {
		expect(
			parseCliArgs(["ingest", "--source", "github", "--user", "jiaweing"])
		).toMatchObject({ command: "ingest", source: "github", user: "jiaweing" });
		expect(parseCliArgs(["ingest", "--source", "github"]).user).toBeUndefined();
		expect(parseCliArgs(["ingest", "--user", "jiaweing"]).source).toBe("all");
	});

	test("rejects a bad login, a missing login and --user with a chat source", () => {
		expect(() =>
			parseCliArgs(["ingest", "--source", "github", "--user", "bad/login"])
		).toThrow("--user needs a valid GitHub login");
		expect(() =>
			parseCliArgs(["ingest", "--source", "github", "--user"])
		).toThrow("--user needs a valid GitHub login");
		expect(() =>
			parseCliArgs(["ingest", "--source", "discord", "--user", "jiaweing"])
		).toThrow("--source github or all");
		expect(() => parseCliArgs(["ingest", "--source", "gitlab"])).toThrow(
			"--source must be discord, telegram, github or all"
		);
	});
});
