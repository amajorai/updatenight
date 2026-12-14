import { basename } from "node:path";

/** One commit as `un progress` reads it: no diff, no file names. */
export interface GitCommit {
	readonly hash: string;
	readonly subject: string;
	/** Commit time, in milliseconds. */
	readonly time: number;
}

/** The member's own recent commits in one repository. */
export interface GitActivity {
	readonly commits: readonly GitCommit[];
	/** The last part of the repository folder's name, e.g. "updatenight". */
	readonly repoName: string;
}

export interface GitResult {
	readonly code: number;
	readonly stderr: string;
	readonly stdout: string;
}

export type GitRunner = (
	args: readonly string[],
	cwd: string,
) => Promise<GitResult>;

const FIELD = "\u001f";
const RECORD = "\u001e";
/** Hash, commit time in seconds and subject, one record per commit. */
export const GIT_LOG_FORMAT = `%H${FIELD}%ct${FIELD}%s${RECORD}`;
/** Most commits one draft reads. */
export const MAX_COMMITS = 200;
const MS_PER_SECOND = 1000;

/** Commits from `git log --format=GIT_LOG_FORMAT` output, newest first. */
export const parseGitLog = (output: string): GitCommit[] => {
	const commits: GitCommit[] = [];
	for (const record of output.split(RECORD)) {
		const [hash, seconds, subject] = record.trim().split(FIELD);
		const time = Number(seconds) * MS_PER_SECOND;
		if (hash && subject !== undefined && Number.isFinite(time)) {
			commits.push({ hash, subject, time });
		}
	}
	return commits;
};

const runGit: GitRunner = async (args, cwd) => {
	let child: ReturnType<typeof Bun.spawn>;
	try {
		child = Bun.spawn(["git", ...args], {
			cwd,
			stderr: "pipe",
			stdin: "ignore",
			stdout: "pipe",
		});
	} catch (error) {
		throw new Error("git was not found. Install git, then try again.", {
			cause: error,
		});
	}
	const [code, stdout, stderr] = await Promise.all([
		child.exited,
		new Response(child.stdout as ReadableStream).text(),
		new Response(child.stderr as ReadableStream).text(),
	]);
	return { code, stderr, stdout };
};

/**
 * The commits the configured git user made on any local branch since
 * `sinceMs`, merges left out. Throws when `cwd` is not in a repository.
 */
export const readGitActivity = async (options: {
	readonly cwd: string;
	readonly git?: GitRunner;
	readonly sinceMs: number;
}): Promise<GitActivity> => {
	const git = options.git ?? runGit;
	const top = await git(["rev-parse", "--show-toplevel"], options.cwd);
	if (top.code !== 0) {
		throw new Error(
			"Not inside a git repository. Run un progress in a project folder, or pass --cwd.",
		);
	}
	const email = (await git(["config", "user.email"], options.cwd)).stdout.trim();
	const log = await git(
		[
			"log",
			"HEAD",
			"--branches",
			"--no-merges",
			`--max-count=${MAX_COMMITS}`,
			`--since=@${Math.floor(options.sinceMs / MS_PER_SECOND)}`,
			...(email ? ["--fixed-strings", `--author=<${email}>`] : []),
			`--format=${GIT_LOG_FORMAT}`,
		],
		options.cwd,
	);
	// A repository without commits has no HEAD yet: nothing to read.
	const commits = log.code === 0 ? parseGitLog(log.stdout) : [];
	return {
		commits,
		repoName: basename(top.stdout.trim()) || "project",
	};
};
