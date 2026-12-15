import { describe, expect, test } from "bun:test";
import { PublicFetchError } from "../component-libraries.ts";
import {
	type ContentDeps,
	fetchSourceContent,
	githubRepoOf,
	githubSocialPreview,
	PRIVATE_REPO_ERROR,
} from "./content.ts";

interface Call {
	headers: Record<string, string>;
	url: string;
}

/** A fetch stand-in that answers GitHub API paths from a table. */
function githubApi(answers: Record<string, Response | Error>) {
	const calls: Call[] = [];
	const fetchStub = ((input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		calls.push({
			url,
			headers: Object.fromEntries(new Headers(init?.headers).entries()),
		});
		const answer = answers[url.replace("https://api.github.com", "")];
		if (answer instanceof Error) {
			return Promise.reject(answer);
		}
		return Promise.resolve(
			answer?.clone() ?? new Response("not found", { status: 404 })
		);
	}) as typeof fetch;
	return { calls, fetch: fetchStub };
}

/** No pause between GitHub API tries in tests. */
const noWait = () => Promise.resolve();

const repoBody = {
	full_name: "Acme/Tool",
	html_url: "https://github.com/Acme/Tool",
	description: "Deploy previews",
	homepage: "https://acme.dev",
	language: "TypeScript",
	license: { name: "MIT License" },
	stargazers_count: 1200,
	topics: ["preview", "deploy"],
	archived: true,
	private: false,
	visibility: "public",
};

describe("GitHub repository links", () => {
	test("reads owner and repo of a repo root only", () => {
		expect(githubRepoOf("https://github.com/acme/tool")).toEqual({
			owner: "acme",
			repo: "tool",
		});
		expect(githubRepoOf("https://github.com/acme/tool.js")).toEqual({
			owner: "acme",
			repo: "tool.js",
		});
		expect(githubRepoOf("https://github.com/acme/tool/issues")).toBeNull();
		expect(githubRepoOf("https://github.com/acme")).toBeNull();
		expect(githubRepoOf("https://gitlab.com/acme/tool")).toBeNull();
		expect(githubRepoOf("http://github.com/acme/tool")).toBeNull();
		for (const reserved of ["orgs", "topics", "marketplace", "sponsors"]) {
			expect(githubRepoOf(`https://github.com/${reserved}/x`)).toBeNull();
		}
	});

	test("the social preview URL names the repo", () => {
		expect(githubSocialPreview("acme", "tool")).toBe(
			"https://opengraph.githubassets.com/1/acme/tool"
		);
	});
});

describe("GitHub content", () => {
	test("reads repo facts and the README under the repo's real name", async () => {
		const readme = Buffer.from("# Tool\nRuns previews.").toString("base64");
		const api = githubApi({
			"/repos/acme/tool": Response.json(repoBody),
			"/repos/Acme/Tool/readme": Response.json({ content: readme }),
		});
		const content = await fetchSourceContent("https://github.com/acme/tool", {
			fetch: api.fetch,
			githubToken: "fixture-token",
		});
		expect(content.state).toBe("ok");
		expect(content.url).toBe("https://github.com/Acme/Tool");
		expect(content.image).toBe(
			"https://opengraph.githubassets.com/1/Acme/Tool"
		);
		expect(content.meta).toEqual({
			title: "Acme/Tool",
			description: "Deploy previews",
		});
		expect(content.readme).toBe("# Tool\nRuns previews.");
		expect(content.github).toEqual({
			fullName: "Acme/Tool",
			htmlUrl: "https://github.com/Acme/Tool",
			archived: true,
			topics: ["preview", "deploy"],
			description: "Deploy previews",
			homepage: "https://acme.dev",
			language: "TypeScript",
			license: "MIT License",
			stars: 1200,
		});
		expect(content.text.split("\n")).toEqual([
			"Repository: Acme/Tool",
			"Description: Deploy previews",
			"Homepage: https://acme.dev",
			"Topics: preview, deploy",
			"Language: TypeScript",
			"License: MIT License",
			"Stars: 1200",
			"Archived: yes",
			"",
			"README:",
			"# Tool",
			"Runs previews.",
		]);
		expect(api.calls.map((call) => call.url)).toEqual([
			"https://api.github.com/repos/acme/tool",
			"https://api.github.com/repos/Acme/Tool/readme",
		]);
		expect(api.calls[0]?.headers.authorization).toBe("Bearer fixture-token");
	});

	test("sends no authorization without a token and leaves out empty facts", async () => {
		const api = githubApi({
			"/repos/acme/bare": Response.json({
				description: "",
				topics: "x",
				private: false,
			}),
			"/repos/acme/bare/readme": new Error("network down"),
		});
		const content = await fetchSourceContent("https://github.com/acme/bare", {
			fetch: api.fetch,
			sleep: noWait,
		});
		expect(content.state).toBe("ok");
		expect(content.github).toEqual({
			fullName: "acme/bare",
			htmlUrl: "https://github.com/acme/bare",
			archived: false,
			topics: [],
		});
		expect(content.text).toBe("Repository: acme/bare");
		expect(content.readme).toBe("");
		expect(api.calls[0]?.headers.authorization).toBeUndefined();
	});

	test("a private, internal or unflagged repo is dead: its README is never read and none of its text comes back", async () => {
		const readme = Buffer.from("# Secret plans").toString("base64");
		const answers: Record<string, unknown>[] = [
			{ ...repoBody, private: true, visibility: "private" },
			{ ...repoBody, visibility: "internal" },
			{ full_name: "Acme/Tool", description: "Deploy previews" },
		];
		for (const answer of answers) {
			const api = githubApi({
				"/repos/acme/tool": Response.json(answer),
				"/repos/Acme/Tool/readme": Response.json({ content: readme }),
			});
			const content = await fetchSourceContent("https://github.com/acme/tool", {
				fetch: api.fetch,
				githubToken: "fixture-token",
			});
			expect(content).toEqual({
				state: "dead",
				text: "",
				meta: {},
				url: "https://github.com/acme/tool",
				error: PRIVATE_REPO_ERROR,
			});
			expect(api.calls.map((call) => call.url)).toEqual([
				"https://api.github.com/repos/acme/tool",
			]);
		}
	});

	test("a missing or blocked repo is dead, other API errors are unreadable", async () => {
		const gone = await fetchSourceContent("https://github.com/acme/gone", {
			fetch: githubApi({}).fetch,
		});
		expect(gone).toMatchObject({ state: "dead", error: "GitHub API 404" });

		const blocked = await fetchSourceContent("https://github.com/acme/dmca", {
			fetch: githubApi({
				"/repos/acme/dmca": new Response("", { status: 451 }),
			}).fetch,
		});
		expect(blocked).toMatchObject({ state: "dead", error: "GitHub API 451" });

		const limited = await fetchSourceContent("https://github.com/acme/tool", {
			fetch: githubApi({
				"/repos/acme/tool": new Response("", { status: 403 }),
			}).fetch,
		});
		expect(limited).toMatchObject({
			state: "unreadable",
			error: "GitHub API 403 for acme/tool",
			url: "https://github.com/acme/tool",
		});

		const offline = await fetchSourceContent("https://github.com/acme/tool", {
			fetch: githubApi({ "/repos/acme/tool": new Error("socket hang up") })
				.fetch,
			sleep: noWait,
		});
		expect(offline).toMatchObject({
			state: "unreadable",
			error: "socket hang up",
		});
		expect(offline.retryLater).toBeUndefined();
	});

	test("a deleted or access-blocked repo is dead", async () => {
		const deleted = await fetchSourceContent("https://github.com/acme/old", {
			fetch: githubApi({
				"/repos/acme/old": new Response("", { status: 410 }),
			}).fetch,
		});
		expect(deleted).toMatchObject({ state: "dead", error: "GitHub API 410" });

		const blocked = await fetchSourceContent("https://github.com/acme/tos", {
			fetch: githubApi({
				"/repos/acme/tos": Response.json(
					{ message: "Repository access blocked" },
					{ status: 403 }
				),
			}).fetch,
		});
		expect(blocked).toMatchObject({
			state: "dead",
			error: "GitHub API 403: Repository access blocked",
		});
	});

	test("the GitHub API rate limit makes the page one to read later", async () => {
		const api = githubApi({
			"/repos/acme/tool": new Response("", {
				status: 403,
				headers: {
					"x-ratelimit-remaining": "0",
					"x-ratelimit-reset": "1796000000",
				},
			}),
		});
		const content = await fetchSourceContent("https://github.com/acme/tool", {
			fetch: api.fetch,
			sleep: noWait,
		});
		expect(content).toMatchObject({
			state: "unreadable",
			retryLater: true,
			error: "GitHub API rate limit reached until 2026-11-30T00:53:20.000Z",
		});
		expect(api.calls).toHaveLength(1);
	});

	test("a GitHub server error is tried again before the page counts as unreadable", async () => {
		let calls = 0;
		const flaky = ((input: string | URL | Request) => {
			const path = String(input).replace("https://api.github.com", "");
			if (path === "/repos/acme/tool") {
				calls++;
				return Promise.resolve(
					calls < 3
						? new Response("", { status: 502 })
						: Response.json(repoBody)
				);
			}
			return Promise.resolve(new Response("", { status: 404 }));
		}) as typeof fetch;
		const content = await fetchSourceContent("https://github.com/acme/tool", {
			fetch: flaky,
			sleep: noWait,
		});
		expect(calls).toBe(3);
		expect(content.state).toBe("ok");
	});
});

describe("web page content", () => {
	function pages(
		answer: (url: string) => Promise<{ html: string; url: string }>
	): ContentDeps {
		return {
			fetch: (() =>
				Promise.reject(
					new Error("no GitHub API here")
				)) as unknown as typeof fetch,
			fetchHtml: answer,
		};
	}

	test("reads text, meta and image from the page after redirects", async () => {
		const html = `<html><head><title>Acme</title>
			<meta name="description" content="Deploy previews">
			<meta property="og:image" content="/og.png"></head>
			<body><script>var x = 1;</script><p>Acme builds previews for each pull request.</p></body></html>`;
		const content = await fetchSourceContent(
			"https://acme.dev",
			pages((url) => Promise.resolve({ html, url: `${url}/home` }))
		);
		expect(content.state).toBe("ok");
		expect(content.url).toBe("https://acme.dev/home");
		expect(content.text).toContain("Acme builds previews");
		expect(content.text).not.toContain("var x");
		expect(content.meta.title).toBe("Acme");
		expect(content.image).toBe("https://acme.dev/og.png");
	});

	test("a page without an image has no image key", async () => {
		const content = await fetchSourceContent(
			"https://acme.dev",
			pages((url) =>
				Promise.resolve({ html: "<p>Plain page text here.</p>", url })
			)
		);
		expect(content.state).toBe("ok");
		expect("image" in content).toBe(false);
	});

	test("a parked domain is dead", async () => {
		const content = await fetchSourceContent(
			"https://acme.dev",
			pages((url) =>
				Promise.resolve({
					html: "<h1>This domain is for sale</h1><p>Buy this domain today.</p>",
					url,
				})
			)
		);
		expect(content).toMatchObject({ state: "dead", error: "parked domain" });
		expect(content.text).toBe("");
	});

	test("DNS failures and 404 are dead, a timeout or block is unreadable", async () => {
		const failWith = (error: unknown) =>
			fetchSourceContent(
				"https://acme.dev",
				pages(() => Promise.reject(error))
			);
		expect(
			(await failWith(new PublicFetchError("no such host", "dns"))).state
		).toBe("dead");
		expect(
			(await failWith(new PublicFetchError("HTTP 404", "http", 404))).state
		).toBe("dead");
		expect(
			(await failWith(new PublicFetchError("HTTP 403", "http", 403))).state
		).toBe("unreadable");
		const timeout = await failWith(new Error("The operation timed out."));
		expect(timeout).toMatchObject({
			state: "unreadable",
			error: "The operation timed out.",
			url: "https://acme.dev",
		});
		expect((await failWith("plain string")).error).toBe("plain string");
	});
});
