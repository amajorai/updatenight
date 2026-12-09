import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SOCIAL_PROVIDER_IDS } from "@updatenight/auth/social-providers";

// A sign-in button that names a provider the server cannot register ends in
// "Provider not found" (live on 9 Dec 2026). These tests fail the build when
// any client asks Better Auth for a provider id the server does not know, and
// when the login or signup page shows the GitHub button without asking the
// server whether GitHub is set up.

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SOURCE = /\.(ts|tsx|js|jsx|mjs)$/;
const SKIP = /(^|[\\/])(node_modules|\.next|dist|build|\.turbo)([\\/]|$)/;

function sourceFiles(): string[] {
	const files: string[] = [];
	for (const group of ["apps", "packages"]) {
		for (const name of readdirSync(join(ROOT, group))) {
			const src = join(ROOT, group, name, "src");
			let entries: string[];
			try {
				entries = readdirSync(src, { recursive: true }) as string[];
			} catch {
				continue;
			}
			for (const entry of entries) {
				if (
					SOURCE.test(entry) &&
					!SKIP.test(entry) &&
					!entry.includes(".test.")
				) {
					files.push(join(src, entry));
				}
			}
		}
	}
	return files;
}

/** Every `provider: "<id>"` inside a `signIn.social(...)` call. */
function socialProvidersUsed(): { file: string; provider: string }[] {
	const used: { file: string; provider: string }[] = [];
	for (const file of sourceFiles()) {
		const text = readFileSync(file, "utf8");
		let at = text.indexOf("signIn.social(");
		while (at !== -1) {
			// The options object of one call: up to its first closing "})".
			const call = text.slice(at, text.indexOf("})", at) + 2);
			for (const match of call.matchAll(/provider:\s*["'`]([^"'`]+)["'`]/g)) {
				used.push({ file: relative(ROOT, file), provider: match[1] ?? "" });
			}
			at = text.indexOf("signIn.social(", at + 1);
		}
	}
	return used;
}

describe("sign-in buttons", () => {
	it("only name providers the server can register", () => {
		const used = socialProvidersUsed();
		// The GitHub button is one of them, so this test cannot pass empty.
		expect(used.map((u) => u.provider)).toContain("github");
		const known: readonly string[] = SOCIAL_PROVIDER_IDS;
		const unknown = used.filter((u) => !known.includes(u.provider));
		expect(unknown).toEqual([]);
	});

	it("show GitHub on login and signup only after the server lists it", () => {
		for (const form of ["sign-in-form.tsx", "sign-up-form.tsx"]) {
			const text = readFileSync(
				join(ROOT, "apps/web/src/components", form),
				"utf8"
			);
			expect(text).toContain('useSignInProvider("github")');
			expect(text).toMatch(/github \? \(\s*<GitHubSignInButton/);
		}
	});
});

describe("loadSignInProviders", () => {
	const fetchMock = mock(async () => Response.json({ providers: ["github"] }));
	const realFetch = globalThis.fetch;

	beforeEach(async () => {
		fetchMock.mockClear();
		globalThis.fetch = fetchMock as unknown as typeof fetch;
		const { resetSignInProviders } = await import(
			"../hooks/use-sign-in-provider"
		);
		resetSignInProviders();
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	it("asks the server once and returns its list", async () => {
		const { loadSignInProviders } = await import(
			"../hooks/use-sign-in-provider"
		);
		expect(await loadSignInProviders()).toEqual(["github"]);
		expect(await loadSignInProviders()).toEqual(["github"]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url] = fetchMock.mock.calls[0] as unknown as [string];
		expect(url).toEndWith("/api/sign-in-providers");
	});

	it("treats a failed request as no provider and asks again next time", async () => {
		const { loadSignInProviders } = await import(
			"../hooks/use-sign-in-provider"
		);
		fetchMock.mockImplementationOnce(
			async () => new Response("", { status: 503 })
		);
		expect(await loadSignInProviders()).toEqual([]);
		expect(await loadSignInProviders()).toEqual(["github"]);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
