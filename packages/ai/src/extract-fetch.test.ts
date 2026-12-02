import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

const configuration: Record<string, string | undefined> = {
	GITHUB_PUBLIC_TOKEN: undefined,
	GITHUB_TOKEN: "fixture-personal-credential",
};
mock.module("@updatenight/env/server", () => ({ env: configuration }));
const { fetchPageContent, PrivateRepoError } = await import(
	"./extract-fetch.ts"
);

interface Call {
	auth: string | null;
	url: string;
}

/** Stubs fetch with GitHub API answers by path, recording every request. */
function stubGithub(answers: Record<string, unknown>): Call[] {
	const calls: Call[] = [];
	spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
				const url = String(input);
				calls.push({
					url,
					auth: new Headers(init?.headers).get("authorization"),
				});
				const answer = answers[url.replace("https://api.github.com", "")];
				return Promise.resolve(
					answer === undefined
						? new Response("not found", { status: 404 })
						: Response.json(answer)
				);
			},
			{ preconnect: globalThis.fetch.preconnect }
		)
	);
	return calls;
}

const readme = { content: Buffer.from("# Secret plans").toString("base64") };

afterEach(() => {
	mock.restore();
	configuration.GITHUB_PUBLIC_TOKEN = undefined;
});

describe("GitHub links in extract", () => {
	test("a private, internal or unflagged repo is refused before its README is read", async () => {
		for (const repo of [
			{ full_name: "acme/secret", private: true, visibility: "private" },
			{ full_name: "acme/secret", private: false, visibility: "internal" },
			{ full_name: "acme/secret", description: "no flag" },
		]) {
			const calls = stubGithub({
				"/repos/acme/secret": repo,
				"/repos/acme/secret/readme": readme,
			});
			await expect(
				fetchPageContent("https://github.com/acme/secret")
			).rejects.toBeInstanceOf(PrivateRepoError);
			expect(calls.map((call) => call.url)).toEqual([
				"https://api.github.com/repos/acme/secret",
			]);
			mock.restore();
		}
	});

	test("a public repo is read with the README, never with the personal token", async () => {
		const calls = stubGithub({
			"/repos/acme/tool": {
				full_name: "acme/tool",
				description: "Deploy previews",
				private: false,
				visibility: "public",
			},
			"/repos/acme/tool/readme": {
				content: Buffer.from("# Tool").toString("base64"),
			},
		});
		const page = await fetchPageContent("https://github.com/acme/tool");
		expect(page.pageContent).toContain("Description: Deploy previews");
		expect(page.readmeMarkdown).toBe("# Tool");
		expect(calls.map((call) => call.auth)).toEqual([null, null]);
	});

	test("the public token is the only one ever sent", async () => {
		configuration.GITHUB_PUBLIC_TOKEN = "fixture-public-credential";
		const calls = stubGithub({
			"/repos/acme/tool": { full_name: "acme/tool", private: false },
		});
		await fetchPageContent("https://github.com/acme/tool");
		expect(calls[0]?.auth).toBe("token fixture-public-credential");
	});
});
