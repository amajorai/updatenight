import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SOCIAL_PROVIDER_IDS } from "@updatenight/auth/social-providers";

// A sign-in button that names a provider the server cannot register ends in
// "Provider not found" (live on 9 Dec 2026). These tests fail the build when
// any client asks Better Auth for a provider id the server does not know, and
// when the login or signup page shows a social button without asking the
// server whether it is set up.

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

const SOCIAL_CALL = "signIn.social(";
const PROVIDER_OPTION = /provider:\s*["'`]([^"'`]+)["'`]/g;
// The buttons sit behind the answer of the server.
const BUTTONS_GATE = /providers\.length > 0 && \(\s*<SocialSignIn\b/;

/**
 * The text of one call, from its name to the bracket that closes it. Brackets
 * are counted, so the result does not depend on how the formatter lays the
 * arguments out; a call that never closes runs to the end of the file.
 */
function callText(text: string, at: number): string {
	let depth = 0;
	for (let i = text.indexOf("(", at); i !== -1 && i < text.length; i++) {
		if (text[i] === "(") {
			depth++;
		} else if (text[i] === ")") {
			depth--;
			if (depth === 0) {
				return text.slice(at, i + 1);
			}
		}
	}
	return text.slice(at);
}

/** Every `provider: "<id>"` inside a `signIn.social(...)` call of one file. */
function socialProvidersIn(text: string): string[] {
	const providers: string[] = [];
	let at = text.indexOf(SOCIAL_CALL);
	while (at !== -1) {
		const call = callText(text, at);
		for (const match of call.matchAll(PROVIDER_OPTION)) {
			providers.push(match[1] ?? "");
		}
		at = text.indexOf(SOCIAL_CALL, at + 1);
	}
	return providers;
}

function socialProvidersUsed(): { file: string; provider: string }[] {
	const used: { file: string; provider: string }[] = [];
	for (const file of sourceFiles()) {
		for (const provider of socialProvidersIn(readFileSync(file, "utf8"))) {
			used.push({ file: relative(ROOT, file), provider });
		}
	}
	return used;
}

describe("reading the provider of a sign-in call", () => {
	it("finds it however the call is laid out", () => {
		const oneLine = `authClient.signIn.social({ provider: "github" })`;
		const twoArguments = [
			"await authClient.signIn.social(",
			"\t{",
			"\t\tcallbackURL: origin + encodeURIComponent(path),",
			'\t\tprovider: "github",',
			"\t},",
			"\t{ onError: (error) => show(error.error.message) }",
			");",
		].join("\n");
		expect(socialProvidersIn(oneLine)).toEqual(["github"]);
		expect(socialProvidersIn(twoArguments)).toEqual(["github"]);
	});

	it("keeps each call's provider apart and stops at the call's end", () => {
		const text = [
			'signIn.social({ provider: "github" });',
			'const other = { provider: "not-a-call" };',
			'signIn.social({ provider: "google" }, {});',
		].join("\n");
		expect(socialProvidersIn(text)).toEqual(["github", "google"]);
		expect(callText(text, 0)).toBe('signIn.social({ provider: "github" })');
	});
});

describe("sign-in buttons", () => {
	it("only name providers the server can register", () => {
		const used = socialProvidersUsed();
		// These two are among them, so this test cannot pass empty.
		expect(used.map((u) => u.provider)).toEqual(
			expect.arrayContaining(["github", "google"])
		);
		const known: readonly string[] = SOCIAL_PROVIDER_IDS;
		const unknown = used.filter((u) => !known.includes(u.provider));
		expect(unknown).toEqual([]);
	});

	it("show on login and signup only after the server lists them", () => {
		for (const form of ["sign-in-form.tsx", "sign-up-form.tsx"]) {
			const text = readFileSync(
				join(ROOT, "apps/web/src/components", form),
				"utf8"
			);
			expect(text).toMatch(BUTTONS_GATE);
			expect(text).not.toContain("SignInButton");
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
