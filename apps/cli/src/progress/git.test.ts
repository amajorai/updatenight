import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	GIT_LOG_FORMAT,
	type GitRunner,
	parseGitLog,
	readGitActivity,
} from "./git.ts";

const F = "\u001f";
const R = "\u001e";

describe("parseGitLog", () => {
	test("reads hash, time and subject of each record", () => {
		expect(
			parseGitLog(`aaa${F}1700000000${F}feat: one${R}\nbbb${F}1690000000${F}fix: two${R}\n`),
		).toEqual([
			{ hash: "aaa", subject: "feat: one", time: 1_700_000_000_000 },
			{ hash: "bbb", subject: "fix: two", time: 1_690_000_000_000 },
		]);
		expect(parseGitLog("")).toEqual([]);
	});
});

describe("readGitActivity", () => {
	test("asks git for the configured author's commits on every local branch", async () => {
		const calls: string[][] = [];
		const git: GitRunner = (args) => {
			calls.push([...args]);
			if (args[0] === "rev-parse") {
				return Promise.resolve({ code: 0, stderr: "", stdout: "/home/ada/code/billing\n" });
			}
			if (args[0] === "config") {
				return Promise.resolve({ code: 0, stderr: "", stdout: "ada@example.test\n" });
			}
			return Promise.resolve({
				code: 0,
				stderr: "",
				stdout: `abc${F}1700000000${F}feat: add export${R}`,
			});
		};
		const activity = await readGitActivity({ cwd: ".", git, sinceMs: 1_699_000_000_500 });

		expect(activity).toEqual({
			commits: [{ hash: "abc", subject: "feat: add export", time: 1_700_000_000_000 }],
			repoName: "billing",
		});
		expect(calls[2]).toEqual([
			"log",
			"HEAD",
			"--branches",
			"--no-merges",
			"--max-count=200",
			"--since=@1699000000",
			"--fixed-strings",
			"--author=<ada@example.test>",
			`--format=${GIT_LOG_FORMAT}`,
		]);
	});

	test("explains when the folder is not a repository", async () => {
		const git: GitRunner = () =>
			Promise.resolve({ code: 128, stderr: "fatal", stdout: "" });
		await expect(readGitActivity({ cwd: ".", git, sinceMs: 0 })).rejects.toThrow(
			"Not inside a git repository",
		);
	});

	test.skipIf(!Bun.which("git"))("reads a real repository", async () => {
		const folder = await mkdtemp(join(tmpdir(), "un-progress-git-"));
		const run = (...args: string[]) =>
			Bun.spawnSync(["git", ...args], {
				cwd: folder,
				env: {
					...process.env,
					GIT_AUTHOR_EMAIL: "ada@example.test",
					GIT_AUTHOR_NAME: "Ada",
					GIT_COMMITTER_EMAIL: "ada@example.test",
					GIT_COMMITTER_NAME: "Ada",
				},
			});
		try {
			run("init", "-q");
			run("config", "user.email", "ada@example.test");
			run("config", "user.name", "Ada");
			await writeFile(join(folder, "a.txt"), "a");
			run("add", "a.txt");
			run("-c", "commit.gpgsign=false", "commit", "-q", "-m", "feat: add the first file");
			const activity = await readGitActivity({ cwd: folder, sinceMs: Date.now() - 60_000 });
			expect(activity.commits.map((c) => c.subject)).toEqual(["feat: add the first file"]);
		} finally {
			await rm(folder, { force: true, recursive: true });
		}
	});
});
