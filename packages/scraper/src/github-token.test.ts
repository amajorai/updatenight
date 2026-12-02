import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const configuration: Record<string, string | undefined> = {
	GITHUB_PUBLIC_TOKEN: undefined,
	GITHUB_TOKEN: "fixture-personal-credential",
	GITHUB_USERNAME: "curator",
};
mock.module("@updatenight/env/server", () => ({ env: configuration }));
const { loadGithubStarMessages } = await import("./bulk/ingest.ts");

const PACKAGES = join(import.meta.dir, "..", "..");
const SOURCE_RE = /\.tsx?$/;
const TEST_RE = /\.test\.tsx?$/;
const PERSONAL_TOKEN_RE = /\bGITHUB_TOKEN\b/;

/** Every non-test TypeScript source file under packages/<name>/src. */
async function sourceFiles(): Promise<string[]> {
	const files: string[] = [];
	for (const pkg of await readdir(PACKAGES)) {
		const src = join(PACKAGES, pkg, "src");
		const entries = await readdir(src, { recursive: true }).catch(() => []);
		for (const entry of entries) {
			const name = String(entry);
			if (SOURCE_RE.test(name) && !TEST_RE.test(name)) {
				files.push(join(src, name));
			}
		}
	}
	return files;
}

afterEach(() => {
	mock.restore();
});

describe("the personal GitHub token", () => {
	test("no package source reads GITHUB_TOKEN: GitHub reads use the public-only token", async () => {
		const readers: string[] = [];
		for (const file of await sourceFiles()) {
			const text = await readFile(file, "utf8");
			if (PERSONAL_TOKEN_RE.test(text)) {
				readers.push(file);
			}
		}
		expect(readers).toEqual([]);
	});

	test("the stars import sends no personal token and drops private stars", async () => {
		const calls: Array<string | null> = [];
		spyOn(globalThis, "fetch").mockImplementation(
			Object.assign(
				(_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
					calls.push(new Headers(init?.headers).get("authorization"));
					return Promise.resolve(
						Response.json([
							{
								starred_at: "2026-12-01T00:00:00Z",
								repo: {
									full_name: "acme/tool",
									html_url: "https://github.com/acme/tool",
									private: false,
								},
							},
							{
								starred_at: "2026-12-01T00:00:00Z",
								repo: {
									full_name: "owner/secret",
									html_url: "https://github.com/owner/secret",
									description: "private plans",
									private: true,
								},
							},
						])
					);
				},
				{ preconnect: globalThis.fetch.preconnect }
			)
		);
		const stars = await loadGithubStarMessages(() => undefined);
		expect(calls).toEqual([null]);
		expect(stars.messages.map((message) => message.id)).toEqual([
			"star:acme/tool",
		]);
		expect(stars.privateUrls).toEqual(["https://github.com/owner/secret"]);
		expect(JSON.stringify(stars.messages)).not.toContain("private plans");
	});
});
