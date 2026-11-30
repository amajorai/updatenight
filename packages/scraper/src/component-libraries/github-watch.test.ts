import { describe, expect, it } from "bun:test";
import {
	PublicFetchError,
	type PublicRequestOptions,
} from "../component-libraries.ts";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import { fetchGithubHead } from "./github-refs.ts";
import { runGithubWatch } from "./github-watch.ts";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const GIT_SUFFIX_RE = /\.git$/;

function pkt(line: string): string {
	return (line.length + 4).toString(16).padStart(4, "0") + line;
}

function advertisementFor(sha: string) {
	const bytes = new TextEncoder().encode(
		`${pkt("# service=git-upload-pack\n")}0000${pkt(`${sha} HEAD\0symref=HEAD:refs/heads/main\n`)}0000`
	);
	// for await reads a sync iterable too
	return {
		*[Symbol.iterator]() {
			yield bytes;
		},
		destroy() {
			// nothing to free
		},
	};
}

/** Head commits by "owner/repo"; a PublicFetchError value is thrown instead. */
function fakeGit(heads: Record<string, string | PublicFetchError>) {
	const calls: Array<{ options?: PublicRequestOptions; url: string }> = [];
	return {
		calls,
		openPublicResponse: (url: string, options?: PublicRequestOptions) => {
			calls.push({ options, url });
			const [, owner, repo] = new URL(url).pathname.split("/");
			const head = heads[`${owner}/${repo?.replace(GIT_SUFFIX_RE, "")}`];
			if (head instanceof PublicFetchError) {
				return Promise.reject(head);
			}
			if (!head) {
				return Promise.reject(new PublicFetchError("HTTP 404", "http", 404));
			}
			return Promise.resolve({
				response: advertisementFor(head) as never,
				url,
			});
		},
	};
}

describe("GitHub head commits", () => {
	it("asks github.com only and refuses redirects to the login page", async () => {
		const git = fakeGit({ "acme/ui": SHA_A });
		const result = await fetchGithubHead({ owner: "acme", repo: "ui" }, git);

		expect(result).toEqual({
			defaultBranch: "main",
			empty: false,
			moved: undefined,
			sha: SHA_A,
			status: "ok",
		});
		expect(git.calls[0]?.url).toBe(
			"https://github.com/acme/ui.git/info/refs?service=git-upload-pack"
		);
		const allow = git.calls[0]?.options?.allowRedirect;
		const from = new URL("https://github.com/acme/ui.git/info/refs");
		expect(
			allow?.(from, new URL("https://github.com/acme-org/ui.git/info/refs"))
		).toBe(true);
		expect(allow?.(from, new URL("https://github.com/login?return_to=x"))).toBe(
			false
		);
		expect(
			allow?.(from, new URL("https://example.com/acme/ui.git/info/refs"))
		).toBe(false);
	});

	it("reports gone or private repositories", async () => {
		const git = fakeGit({
			"acme/private": new PublicFetchError("HTTP 401", "http", 401),
			"acme/login": new PublicFetchError(
				"redirect",
				"redirect",
				302,
				"https://github.com/login"
			),
			"acme/flaky": new PublicFetchError("HTTP 500", "http", 500),
		});
		expect(await fetchGithubHead({ owner: "acme", repo: "gone" }, git)).toEqual(
			{
				reason: "HTTP 404",
				status: "unavailable",
			}
		);
		expect(
			(await fetchGithubHead({ owner: "acme", repo: "private" }, git)).status
		).toBe("unavailable");
		expect(
			(await fetchGithubHead({ owner: "acme", repo: "login" }, git)).status
		).toBe("unavailable");
		expect(
			(await fetchGithubHead({ owner: "acme", repo: "flaky" }, git)).status
		).toBe("error");
	});
});

describe("GitHub watch runs", () => {
	const seed = () => [
		{
			_id: "lib",
			kind: "component-library",
			slug: "acme-ui",
			name: "Acme UI",
			homepageUrl: "https://ui.acme.dev",
			repoUrl: "https://github.com/acme/ui",
		},
		{
			_id: "tool",
			kind: "tool",
			slug: "acme-cli",
			name: "Acme CLI",
			homepageUrl: "https://acme.dev",
			repoUrl: "https://github.com/acme/cli",
		},
		{
			_id: "gone",
			kind: "mcp",
			slug: "gone-mcp",
			name: "Gone",
			homepageUrl: "https://gone.dev",
			repoUrl: "https://github.com/acme/gone",
		},
		{
			_id: "site",
			kind: "tool",
			slug: "no-repo",
			name: "No repo",
			homepageUrl: "https://norepo.dev",
			repoUrl: "https://gitlab.com/acme/x",
		},
		{
			_id: "part",
			kind: "component",
			slug: "acme-ui-button",
			name: "Button",
			homepageUrl: "https://ui.acme.dev",
			repoUrl: "https://github.com/acme/ui",
			parentLibraryId: "lib",
		},
		{
			_id: "junk",
			kind: "tool",
			slug: "junk",
			name: "Junk",
			homepageUrl: "https://junk.dev",
			repoUrl: `https://github.com/acme/${"x".repeat(120)}`,
		},
	];

	it("records heads, notices new commits, and discovers changed libraries again", async () => {
		const Entry = new FakeEntryModel(seed());
		const changedLibraries: string[] = [];
		const t0 = new Date("2026-11-29T00:00:00Z");
		const first = await runGithubWatch(Entry, {
			delayMs: 0,
			network: fakeGit({ "acme/ui": SHA_A, "acme/cli": SHA_A }),
			now: () => t0,
			onLibraryChanged: (library) => {
				changedLibraries.push(library.slug);
				return Promise.resolve();
			},
		});

		expect(first).toMatchObject({
			checked: 4,
			errors: 0,
			invalid: 1,
			reachable: 2,
			unavailable: 1,
			changed: 0,
		});
		expect(first.unavailableRepos).toEqual([
			"acme/gone (mcp gone-mcp): HTTP 404",
		]);
		expect(Entry.docs[0]?.github).toEqual({
			owner: "acme",
			repo: "ui",
			headSha: SHA_A,
			defaultBranch: "main",
			checkedAt: t0,
			status: "ok",
		});
		expect(Entry.docs[3]?.github).toBeUndefined();
		// The linked component is covered by its library, never checked alone.
		expect(Entry.docs[4]?.github).toBeUndefined();
		expect(Entry.docs[5]?.github).toMatchObject({
			status: "invalid",
			error: "not a repository URL",
			checkedAt: t0,
		});

		// Within six hours nothing is due.
		const soon = await runGithubWatch(Entry, {
			delayMs: 0,
			network: fakeGit({}),
			now: () => new Date(t0.getTime() + 60 * 60 * 1000),
		});
		expect(soon.checked).toBe(0);

		const t1 = new Date(t0.getTime() + 7 * 60 * 60 * 1000);
		const second = await runGithubWatch(Entry, {
			delayMs: 0,
			limit: 4,
			network: fakeGit({ "acme/ui": SHA_B, "acme/cli": SHA_A }),
			now: () => t1,
			onLibraryChanged: (library) => {
				changedLibraries.push(library.slug);
				return Promise.resolve();
			},
		});

		expect(second).toMatchObject({
			checked: 4,
			changed: 1,
			invalid: 1,
			librariesResynced: 1,
			unavailable: 1,
		});
		expect(changedLibraries).toEqual(["acme-ui"]);
		expect(Entry.docs[0]?.github).toMatchObject({
			headSha: SHA_B,
			changedAt: t1,
			checkedAt: t1,
		});
		expect(Entry.docs[1]?.github).toMatchObject({
			headSha: SHA_A,
			checkedAt: t1,
		});
		expect(
			(Entry.docs[1]?.github as { changedAt?: Date }).changedAt
		).toBeUndefined();
	});
});
