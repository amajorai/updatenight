import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
	assertSubscriptionAuth,
	buildClaudeEnv,
	type ClaudeAccount,
	ClaudeAuthError,
	ClaudeBillingError,
	ClaudeLimitError,
	claudeLoginAvailable,
	discoverAccountDirs,
	isAuthMessage,
	isLimitMessage,
	limitResetTime,
	resetClaudeAccountPool,
	withClaudeAccount,
} from "./claude-accounts.ts";

// The same rule as removeTempFolder in @updatenight/config (testing/temp-folder):
// @updatenight/ai does not depend on that package, and adding it would change
// the lockfile, so this test keeps a local copy. It deletes `path` only when it
// is not empty, lies inside the temp folder and is not the current folder or
// one of its parents; otherwise it throws and deletes nothing.
function isSameOrInside(parent: string, child: string): boolean {
	const rel = relative(parent, child);
	return !(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel));
}

function removeTempFolder(path: string): void {
	const target = resolve(path);
	const temp = resolve(tmpdir());
	if (
		path.trim() === "" ||
		target === temp ||
		!isSameOrInside(temp, target) ||
		isSameOrInside(target, process.cwd())
	) {
		throw new Error(`Refusing to delete ${JSON.stringify(path)}.`);
	}
	rmSync(target, { force: true, recursive: true });
}

const HOUR_MS = 60 * 60 * 1000;
const WEEKLY_REST_HOURS = 6;
const QUEUED_CALLS = 6;
const PER_ACCOUNT = 2;

function account(id: string, coolUntil = 0): ClaudeAccount {
	return { configDir: `/accounts/${id}`, coolUntil, id, inFlight: 0 };
}

async function catchError(run: () => Promise<unknown>): Promise<unknown> {
	try {
		await run();
	} catch (err) {
		return err;
	}
	return null;
}

afterEach(() => {
	resetClaudeAccountPool();
});

describe("buildClaudeEnv", () => {
	test("never passes API keys or app secrets to the Claude process", () => {
		const childEnv = buildClaudeEnv(account("a"), {
			ANTHROPIC_API_KEY: "fixture-key",
			ANTHROPIC_AUTH_TOKEN: "fixture-token",
			ANTHROPIC_BASE_URL: "https://proxy.example",
			CLAUDE_CODE_USE_BEDROCK: "1",
			DATABASE_URL: "mongodb://fixture",
			PATH: "/bin",
		});
		expect(childEnv).toEqual({
			CLAUDE_CONFIG_DIR: "/accounts/a",
			PATH: "/bin",
		});
	});

	test("an account folder wins over an inherited token or config folder", () => {
		const childEnv = buildClaudeEnv(account("a"), {
			CLAUDE_CODE_OAUTH_TOKEN: "fixture-oauth",
			CLAUDE_CONFIG_DIR: "/elsewhere",
		});
		expect(childEnv).toEqual({ CLAUDE_CONFIG_DIR: "/accounts/a" });
	});

	test("the default login may use a subscription token", () => {
		const childEnv = buildClaudeEnv(
			{ configDir: null, coolUntil: 0, id: "default", inFlight: 0 },
			{ ANTHROPIC_API_KEY: "fixture-key", CLAUDE_CODE_OAUTH_TOKEN: "fixture" }
		);
		expect(childEnv).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "fixture" });
	});
});

describe("assertSubscriptionAuth", () => {
	test("accepts subscription logins", () => {
		expect(() => assertSubscriptionAuth("none")).not.toThrow();
		expect(() => assertSubscriptionAuth("oauth")).not.toThrow();
		expect(() => assertSubscriptionAuth(undefined)).not.toThrow();
	});

	test("refuses every API key source", () => {
		for (const source of ["user", "project", "org", "temporary", "env"]) {
			expect(() => assertSubscriptionAuth(source)).toThrow(ClaudeBillingError);
		}
	});
});

describe("limit messages", () => {
	test("recognises subscription limit texts", () => {
		expect(isLimitMessage("You've hit your session limit")).toBe(true);
		expect(isLimitMessage("You've hit your limit, resets 11:10pm")).toBe(true);
		expect(isLimitMessage("Claude usage limit reached")).toBe(true);
		expect(isLimitMessage("Timeout after 1000ms")).toBe(false);
	});

	test("recognises a broken login", () => {
		expect(isAuthMessage("Not logged in. Please run /login")).toBe(true);
		expect(isAuthMessage("AI answer was not valid JSON")).toBe(false);
	});

	test("reads the reset time from the message", () => {
		const now = new Date(2026, 10, 26, 20, 0, 0);
		const reset = limitResetTime("hit your limit, resets 11:10pm", now);
		expect(reset.getHours()).toBe(23);
		expect(reset.getMinutes()).toBe(10);
		expect(reset.getDate()).toBe(26);
	});

	test("a reset time already past today means tomorrow", () => {
		const now = new Date(2026, 10, 26, 20, 0, 0);
		const reset = limitResetTime("resets 3am", now);
		expect(reset.getDate()).toBe(27);
		expect(reset.getHours()).toBe(3);
	});

	test("falls back to a fixed rest without a time", () => {
		const now = new Date(2026, 10, 26, 20, 0, 0);
		const session = limitResetTime("hit your session limit", now);
		const weekly = limitResetTime("hit your weekly limit", now);
		expect(session.getTime() - now.getTime()).toBe(HOUR_MS / 2);
		expect(weekly.getTime() - now.getTime()).toBe(WEEKLY_REST_HOURS * HOUR_MS);
	});
});

describe("discoverAccountDirs", () => {
	test("lists only folders that hold a login, minus exclusions", () => {
		const root = mkdtempSync(join(tmpdir(), "un-accounts-"));
		const extra = mkdtempSync(join(tmpdir(), "un-account-extra-"));
		try {
			for (const name of ["one", "two", "empty", "skipme"]) {
				mkdirSync(join(root, name));
			}
			for (const name of ["one", "two", "skipme"]) {
				writeFileSync(join(root, name, ".credentials.json"), "{}");
			}
			writeFileSync(join(extra, ".credentials.json"), "{}");
			const dirs = discoverAccountDirs({
				CLAUDE_ACCOUNT_DIRS: [extra, join(root, "empty")].join(delimiter),
				CLAUDE_ACCOUNT_EXCLUDE: "skipme",
				CLAUDE_ACCOUNTS_ROOT: root,
			});
			expect(dirs).toEqual([extra, join(root, "one"), join(root, "two")]);
		} finally {
			removeTempFolder(extra);
			removeTempFolder(root);
		}
	});

	test("returns nothing when nothing is configured", () => {
		expect(discoverAccountDirs({})).toEqual([]);
	});
});

describe("claudeLoginAvailable", () => {
	test("finds no login on a server that has none", () => {
		const empty = mkdtempSync(join(tmpdir(), "un-no-login-"));
		try {
			expect(claudeLoginAvailable({ CLAUDE_CONFIG_DIR: empty }, "linux")).toBe(
				false
			);
			expect(
				claudeLoginAvailable(
					{
						CLAUDE_ACCOUNT_DIRS: join(empty, "missing"),
						CLAUDE_ACCOUNTS_ROOT: empty,
						CLAUDE_CODE_OAUTH_TOKEN: "  ",
						CLAUDE_CONFIG_DIR: empty,
					},
					"win32"
				)
			).toBe(false);
		} finally {
			removeTempFolder(empty);
		}
	});

	test("finds an account folder, a subscription token or the default login", () => {
		const empty = mkdtempSync(join(tmpdir(), "un-no-login-"));
		const signedIn = mkdtempSync(join(tmpdir(), "un-login-"));
		try {
			writeFileSync(join(signedIn, ".credentials.json"), "{}");
			expect(
				claudeLoginAvailable(
					{ CLAUDE_ACCOUNT_DIRS: signedIn, CLAUDE_CONFIG_DIR: empty },
					"linux"
				)
			).toBe(true);
			expect(
				claudeLoginAvailable(
					{ CLAUDE_CODE_OAUTH_TOKEN: "fixture", CLAUDE_CONFIG_DIR: empty },
					"linux"
				)
			).toBe(true);
			expect(
				claudeLoginAvailable({ CLAUDE_CONFIG_DIR: signedIn }, "linux")
			).toBe(true);
		} finally {
			removeTempFolder(signedIn);
			removeTempFolder(empty);
		}
	});

	test("an API key is never a login", () => {
		const empty = mkdtempSync(join(tmpdir(), "un-no-login-"));
		try {
			expect(
				claudeLoginAvailable(
					{
						ANTHROPIC_API_KEY: "fixture-key",
						ANTHROPIC_AUTH_TOKEN: "fixture-token",
						CLAUDE_CONFIG_DIR: empty,
					},
					"linux"
				)
			).toBe(false);
		} finally {
			removeTempFolder(empty);
		}
	});

	test("leaves the answer to the call on macOS, where no file can tell", () => {
		const empty = mkdtempSync(join(tmpdir(), "un-no-login-"));
		try {
			expect(claudeLoginAvailable({ CLAUDE_CONFIG_DIR: empty }, "darwin")).toBe(
				true
			);
		} finally {
			removeTempFolder(empty);
		}
	});
});

describe("withClaudeAccount", () => {
	test("moves to the next account when one hits its limit", async () => {
		const first = account("first");
		const second = account("second");
		resetClaudeAccountPool([first, second]);
		const used: string[] = [];
		const result = await withClaudeAccount((current) => {
			used.push(current.id);
			if (current.id === "first") {
				return Promise.reject(new Error("You've hit your session limit"));
			}
			return Promise.resolve("ok");
		});
		expect(result).toBe("ok");
		expect(used).toEqual(["first", "second"]);
		expect(first.coolUntil).toBeGreaterThan(Date.now());
		expect(first.inFlight).toBe(0);
		expect(second.inFlight).toBe(0);
	});

	test("throws ClaudeLimitError with the earliest reset when all rest", async () => {
		const soon = Date.now() + HOUR_MS;
		resetClaudeAccountPool([account("a", soon + HOUR_MS), account("b", soon)]);
		const caught = await catchError(() =>
			withClaudeAccount(() => Promise.resolve("never"))
		);
		expect(caught).toBeInstanceOf(ClaudeLimitError);
		expect((caught as ClaudeLimitError).retryAt.getTime()).toBe(soon);
	});

	test("fails fast with a clear error when no login works", async () => {
		resetClaudeAccountPool([account("only")]);
		const caught = await catchError(() =>
			withClaudeAccount(() =>
				Promise.reject(new Error("Not logged in. Please run /login"))
			)
		);
		expect(caught).toBeInstanceOf(ClaudeAuthError);
		expect((caught as Error).message).toContain("operator machine");
	});

	test("a billing refusal is never retried on another account", async () => {
		resetClaudeAccountPool([account("a"), account("b")]);
		let calls = 0;
		const caught = await catchError(() =>
			withClaudeAccount(() => {
				calls++;
				return Promise.reject(new ClaudeBillingError("user"));
			})
		);
		expect(caught).toBeInstanceOf(ClaudeBillingError);
		expect(calls).toBe(1);
	});

	test("other errors pass through unchanged and free the slot", async () => {
		const only = account("only");
		resetClaudeAccountPool([only]);
		const caught = await catchError(() =>
			withClaudeAccount(() =>
				Promise.reject(new Error("AI answer was not valid JSON"))
			)
		);
		expect((caught as Error).message).toBe("AI answer was not valid JSON");
		expect(only.inFlight).toBe(0);
		expect(only.coolUntil).toBe(0);
	});

	test("queues calls beyond the pool's capacity", async () => {
		resetClaudeAccountPool([account("only")]);
		let running = 0;
		let peak = 0;
		const work = async () => {
			running++;
			peak = Math.max(peak, running);
			await new Promise((resolve) => setTimeout(resolve, 10));
			running--;
			return true;
		};
		const results = await Promise.all(
			Array.from({ length: QUEUED_CALLS }, () => withClaudeAccount(work))
		);
		expect(results).toHaveLength(QUEUED_CALLS);
		expect(peak).toBeLessThanOrEqual(PER_ACCOUNT);
	});
});
