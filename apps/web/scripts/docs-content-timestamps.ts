import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
	gitDate,
	hasFullHistory,
	MANIFEST_FILE,
	readManifest,
	staleEntries,
} from "../src/docs/lib/content-history";

// Writes or checks content-timestamps.json, the page dates a Docker build reads
// in place of the Git history (see src/docs/lib/content-history.ts).
//   bun scripts/docs-content-timestamps.ts            write it from the Git history
//   bun scripts/docs-content-timestamps.ts --staged   same, staged pages dated now (pre-commit hook)
//   bun scripts/docs-content-timestamps.ts --check    fail when it is out of date (bun run verify)

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = new Set(process.argv.slice(2));
const MDX_FILE = /\.mdx?$/;

const gitText = (...gitArgs: string[]) =>
	execFileSync("git", gitArgs, { cwd: appDir, encoding: "utf8" }).trim();

const git = (...gitArgs: string[]) =>
	gitText(...gitArgs)
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => MDX_FILE.test(line));

interface Staged {
	/** Pages added or edited in the staged commit: dated now. */
	edited: Set<string>;
	/** Pages moved unchanged, new path to old path: they keep the old date. */
	moved: Map<string, string>;
	/** The repo root, where the old paths start. */
	root: string;
}

// The diff covers the whole repo on purpose: a path filter hides a moved
// page's old path, so Git would report an added page.
function stagedPages(): Staged {
	const root = gitText("rev-parse", "--show-toplevel");
	const prefix = gitText("rev-parse", "--show-prefix");
	const docs = `${prefix}content/docs/`;
	const edited = new Set<string>();
	const moved = new Map<string, string>();
	for (const line of git("diff", "--cached", "--name-status", "-M")) {
		const [status = "", from = "", to = from] = line.split("\t");
		if (!to.startsWith(docs)) {
			continue;
		}
		const page = to.slice(prefix.length);
		if (status === "R100") {
			moved.set(page, from);
		} else if (status !== "D") {
			edited.add(page);
		}
	}
	return { edited, moved, root };
}

async function pageDate(file: string, staged: Staged | undefined) {
	if (staged?.edited.has(file)) {
		return new Date().toISOString();
	}
	const from = staged?.moved.get(file);
	return from && staged
		? await gitDate(staged.root, from)
		: await gitDate(appDir, file);
}

async function collect(stagedNow: boolean) {
	const staged = stagedNow ? stagedPages() : undefined;
	const dates: Record<string, string> = {};
	for (const file of git("ls-files", "--", "content/docs").sort()) {
		const date = await pageDate(file, staged);
		if (date) {
			dates[file] = date;
		}
	}
	return dates;
}

if (!(await hasFullHistory(appDir))) {
	process.stdout.write(
		`${MANIFEST_FILE}: skipped, this clone has no full Git history\n`
	);
	process.exit(0);
}

if (args.has("--check")) {
	const stale = staleEntries(await collect(false), readManifest(appDir));
	if (stale.length > 0) {
		process.stderr.write(
			`${MANIFEST_FILE} is out of date for:\n${stale.map((key) => `  ${key}`).join("\n")}\nRun: bun run --cwd apps/web docs:timestamps, then commit the file.\n`
		);
		process.exit(1);
	}
	process.stdout.write(`${MANIFEST_FILE}: current\n`);
} else {
	const dates = await collect(args.has("--staged"));
	writeFileSync(
		path.join(appDir, MANIFEST_FILE),
		`${JSON.stringify(dates, null, 2)}\n`
	);
	process.stdout.write(
		`${MANIFEST_FILE}: ${Object.keys(dates).length} pages\n`
	);
}
