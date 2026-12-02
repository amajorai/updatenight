import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

const configuration: Record<string, string | undefined> = {
	GITHUB_PUBLIC_TOKEN: "fixture-github-credential",
	GITHUB_TOKEN: "fixture-personal-credential",
	GITHUB_USERNAME: "curator",
};
mock.module("@updatenight/env/server", () => ({ env: configuration }));
const { discoverGitHubStars } = await import("./github.ts");

interface Repo {
	description: string | null;
	full_name: string;
	homepage: string | null;
	html_url: string;
	private?: boolean;
	topics: string[];
	visibility?: string;
}

function repo(n: number, fields: Partial<Repo> = {}): Repo {
	return {
		description: `Repo ${n}`,
		full_name: `owner/repo-${n}`,
		homepage: null,
		html_url: `https://github.com/owner/repo-${n}`,
		private: false,
		topics: [],
		visibility: "public",
		...fields,
	};
}

function pageOf(start: number, size: number): Repo[] {
	return Array.from({ length: size }, (_, i) => repo(start + i));
}

interface Call {
	init?: RequestInit;
	url: string;
}

/** Stubs fetch with one response per star page, recording every request. */
function stubPages(pages: Array<Repo[] | Response>): Call[] {
	const calls: Call[] = [];
	spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
				calls.push({ url: String(input), init });
				const next = pages[calls.length - 1] ?? [];
				return Promise.resolve(
					next instanceof Response ? next : Response.json(next)
				);
			},
			{ preconnect: globalThis.fetch.preconnect }
		)
	);
	return calls;
}

afterEach(() => {
	mock.restore();
	configuration.GITHUB_PUBLIC_TOKEN = "fixture-github-credential";
	configuration.GITHUB_USERNAME = "curator";
});

describe("discoverGitHubStars", () => {
	test("asks the starred API of the curator with the token in the header", async () => {
		const calls = stubPages([[repo(1)]]);
		const found = await discoverGitHubStars();
		expect(calls).toHaveLength(1);
		const url = new URL(calls[0].url);
		expect(url.pathname).toBe("/users/curator/starred");
		expect(url.searchParams.get("per_page")).toBe("100");
		expect(url.searchParams.get("page")).toBe("1");
		expect(calls[0].url).not.toContain("fixture-github-credential");
		const headers = new Headers(calls[0].init?.headers);
		expect(headers.get("authorization")).toBe(
			"token fixture-github-credential"
		);
		expect(headers.get("accept")).toBe("application/vnd.github+json");
		expect(found).toHaveLength(1);
		expect(found[0]).toMatchObject({
			url: "https://github.com/owner/repo-1",
			sourceKind: "github",
			sourceRef: "owner/repo-1",
		});
		expect(found[0].discoveredAt).toBeInstanceOf(Date);
	});

	test("sends no authorization header without the public token, never the personal one", async () => {
		configuration.GITHUB_PUBLIC_TOKEN = undefined;
		const calls = stubPages([[repo(1)]]);
		await discoverGitHubStars();
		expect(new Headers(calls[0].init?.headers).has("authorization")).toBe(
			false
		);
	});

	test("without a username it fails before any request", async () => {
		configuration.GITHUB_USERNAME = undefined;
		const calls = stubPages([[repo(1)]]);
		await expect(discoverGitHubStars()).rejects.toThrow("GITHUB_USERNAME");
		expect(calls).toHaveLength(0);
	});

	test("an API error names the status", async () => {
		stubPages([
			new Response("limited", { status: 403, statusText: "Forbidden" }),
		]);
		await expect(discoverGitHubStars()).rejects.toThrow(
			"GitHub stars API error: 403 Forbidden"
		);
	});

	test("pages on while pages are full and stops at a short page", async () => {
		const calls = stubPages([pageOf(1, 100), pageOf(101, 100), pageOf(201, 3)]);
		const found = await discoverGitHubStars();
		expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual([
			"1",
			"2",
			"3",
		]);
		expect(found).toHaveLength(203);
		expect(found.at(-1)?.sourceRef).toBe("owner/repo-203");
	});

	test("stops at an empty page after a full one", async () => {
		const calls = stubPages([pageOf(1, 100), []]);
		expect(await discoverGitHubStars()).toHaveLength(100);
		expect(calls).toHaveLength(2);
	});

	test("a limit stops inside the first page without asking for more", async () => {
		const calls = stubPages([pageOf(1, 100), pageOf(101, 100)]);
		const found = await discoverGitHubStars(2);
		expect(found.map((c) => c.sourceRef)).toEqual([
			"owner/repo-1",
			"owner/repo-2",
		]);
		expect(calls).toHaveLength(1);
	});
});

describe("private stars", () => {
	test("a private or internal star never becomes a candidate, and a repo without a visibility flag counts as private", async () => {
		const { private: _flag, ...unflagged } = repo(4);
		stubPages([
			[
				repo(1),
				repo(2, { private: true, visibility: "private" }),
				repo(3, { private: false, visibility: "internal" }),
				unflagged,
				repo(5),
			],
		]);
		const found = await discoverGitHubStars();
		expect(found.map((c) => c.sourceRef)).toEqual([
			"owner/repo-1",
			"owner/repo-5",
		]);
		const text = found.map((c) => c.rawText).join(" | ");
		for (const hidden of ["repo-2", "repo-3", "repo-4"]) {
			expect(text).not.toContain(hidden);
		}
	});
});

describe("the text handed to the model", () => {
	async function textOf(fields: Partial<Repo>): Promise<string> {
		stubPages([[repo(7, fields)]]);
		const found = await discoverGitHubStars();
		return found[0]?.rawText ?? "";
	}

	test("name, description, topics and a real homepage, one per line", async () => {
		expect(
			await textOf({
				description: "Fast thing",
				topics: ["cli", "rust"],
				homepage: "  https://fast.dev  ",
			})
		).toBe(
			"owner/repo-7: Fast thing\nTopics: cli, rust\nHomepage: https://fast.dev"
		);
	});

	test("a missing description and no topics leave only the name line", async () => {
		expect(await textOf({ description: null })).toBe("owner/repo-7: ");
	});

	test("placeholder and non-web homepages are left out", async () => {
		for (const homepage of [
			"https://example.com",
			"http://www.example.com/",
			"http://localhost",
			"https://PLACEHOLDER.com/",
			"#",
			"fast.dev",
			"",
		]) {
			expect(await textOf({ homepage })).toBe("owner/repo-7: Repo 7");
			mock.restore();
		}
	});

	test("a page under a placeholder domain is kept as a homepage", async () => {
		expect(await textOf({ homepage: "https://example.com/docs" })).toBe(
			"owner/repo-7: Repo 7\nHomepage: https://example.com/docs"
		);
	});
});
