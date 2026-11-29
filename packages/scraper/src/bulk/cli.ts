/**
 * Bulk scraper command line. Run from the repo root:
 *
 *   bun run bulk ingest   [--source discord|telegram|github|all] [--file result.json] [--channel news|vault] [--user <github login>]
 *   bun run bulk triage   [--limit N] [--concurrency N]
 *   bun run bulk extract  [--limit N] [--concurrency N]
 *   bun run bulk news     [--limit N] [--concurrency N]
 *   bun run bulk normalize-categories [--dry-run]
 *   bun run bulk covers   [--limit N] [--concurrency N] [--only-github-cards] [--kind a,b] [--force] [--dry-run]
 *   bun run bulk all      [--limit N] [--concurrency N]
 *   bun run bulk status
 *
 * --source github reads the public stars of --user (default GITHUB_USERNAME).
 * "all" reads them too when a user is set, and skips them otherwise.
 *
 * Every stage can be stopped and run again: finished items are not redone
 * and nothing is duplicated. Exit code 2 means every Claude subscription
 * account is at its limit; the message says when to run again.
 */
import { runCovers } from "./covers.ts";
import { loadPipelineDeps, StageLimitError } from "./deps.ts";
import { runExtract } from "./extract.ts";
import { isValidGithubLogin } from "./github-stars-source.ts";
import { type IngestSource, runIngest } from "./ingest.ts";
import { pipelineCounts } from "./job.ts";
import { runNews } from "./news.ts";
import { runNormalizeCategories } from "./normalize-categories.ts";
import { runPipeline } from "./pipeline.ts";
import { runTriage } from "./triage.ts";

const COMMANDS = [
	"ingest",
	"triage",
	"extract",
	"news",
	"normalize-categories",
	"covers",
	"all",
	"status",
] as const;
type Command = (typeof COMMANDS)[number];

export interface CliArgs {
	channel?: string;
	command: Command;
	concurrency?: number;
	dryRun: boolean;
	file?: string;
	/** covers: check entries again even when checked after their last change. */
	force?: boolean;
	/** covers: only these entry kinds (--kind tool,skill). */
	kinds?: string[];
	limit?: number;
	/** covers: only entries with a GitHub card, no cover or a pending one. */
	onlyGithubCards?: boolean;
	source: IngestSource;
	user?: string;
}

function positiveInt(flag: string, value: string | undefined): number {
	const parsed = Number(value);
	if (!(Number.isInteger(parsed) && parsed > 0)) {
		throw new Error(`${flag} needs a positive whole number`);
	}
	return parsed;
}

const SOURCES: readonly IngestSource[] = [
	"discord",
	"telegram",
	"github",
	"all",
];

function ingestSource(value: string | undefined): IngestSource {
	const source = SOURCES.find((candidate) => candidate === value);
	if (!source) {
		throw new Error("--source must be discord, telegram, github or all");
	}
	return source;
}

function githubLogin(value: string | undefined): string {
	if (!(value && isValidGithubLogin(value))) {
		throw new Error("--user needs a valid GitHub login");
	}
	return value;
}

const COVER_KIND_RE = /^[a-z][a-z-]*$/;

/** covers: a comma list of entry kinds. */
function coverKinds(value: string | undefined): string[] {
	const kinds = (value ?? "")
		.split(",")
		.map((kind) => kind.trim())
		.filter(Boolean);
	if (kinds.length === 0 || !kinds.every((kind) => COVER_KIND_RE.test(kind))) {
		throw new Error(
			"--kind needs a comma list of entry kinds, e.g. tool,skill"
		);
	}
	return kinds;
}

/** Flags that only make sense with one source. */
function checkSourceFlags(args: CliArgs): void {
	if (args.file && args.source !== "telegram") {
		throw new Error(
			"--file reads a Telegram export: use it with --source telegram"
		);
	}
	if (args.user && args.source !== "github" && args.source !== "all") {
		throw new Error(
			"--user names whose GitHub stars to read: use it with --source github or all"
		);
	}
}

export function parseCliArgs(argv: readonly string[]): CliArgs {
	const [command, ...rest] = argv;
	if (!(command && (COMMANDS as readonly string[]).includes(command))) {
		throw new Error(`Usage: bun run bulk <${COMMANDS.join("|")}> [options]`);
	}
	const args: CliArgs = {
		command: command as Command,
		dryRun: false,
		source: "all",
	};
	for (let i = 0; i < rest.length; i++) {
		const flag = rest[i];
		const value = rest[i + 1];
		switch (flag) {
			case "--limit":
				args.limit = positiveInt(flag, value);
				i++;
				break;
			case "--concurrency":
				args.concurrency = positiveInt(flag, value);
				i++;
				break;
			case "--source":
				args.source = ingestSource(value);
				i++;
				break;
			case "--file":
				if (!value) {
					throw new Error("--file needs a path");
				}
				args.file = value;
				i++;
				break;
			case "--channel":
				if (!value) {
					throw new Error("--channel needs a name");
				}
				args.channel = value;
				i++;
				break;
			case "--user":
				args.user = githubLogin(value);
				i++;
				break;
			case "--dry-run":
				args.dryRun = true;
				break;
			// covers stage flags
			case "--only-github-cards":
				args.onlyGithubCards = true;
				break;
			case "--force":
				args.force = true;
				break;
			case "--kind":
				args.kinds = coverKinds(value);
				i++;
				break;
			default:
				throw new Error(`Unknown option ${flag}`);
		}
	}
	checkSourceFlags(args);
	return args;
}

function printResult(label: string, result: Record<string, number>): void {
	const parts = Object.entries(result).map(([key, value]) =>
		Number.isInteger(value) ? `${key} ${value}` : `${key} ${value.toFixed(1)}`
	);
	console.log(`${label}: ${parts.join(", ")}`);
	if (result.calls && result.callSeconds !== undefined) {
		console.log(
			`${label}: ${(result.callSeconds / result.calls).toFixed(1)} s per call, ${(result.items / result.calls).toFixed(1)} items per call`
		);
	}
}

async function main(argv: readonly string[]): Promise<number> {
	const args = parseCliArgs(argv);
	const deps = await loadPipelineDeps();
	await deps.connect();
	const stage = { limit: args.limit, concurrency: args.concurrency };
	switch (args.command) {
		case "ingest":
			printResult("ingest", {
				...(await runIngest(deps, {
					source: args.source,
					file: args.file,
					channel: args.channel,
					user: args.user,
				})),
			});
			break;
		case "triage":
			printResult("triage", await runTriage(deps, stage));
			break;
		case "extract":
			printResult("extract", await runExtract(deps, stage));
			break;
		case "news":
			printResult("news", await runNews(deps, stage));
			break;
		case "normalize-categories":
			printResult(
				"normalize-categories",
				await runNormalizeCategories(deps, { dryRun: args.dryRun })
			);
			break;
		case "covers":
			try {
				printResult(
					"covers",
					await runCovers(deps, {
						...stage,
						dryRun: args.dryRun,
						force: args.force,
						kinds: args.kinds,
						onlyGithubCards: args.onlyGithubCards,
					})
				);
			} finally {
				await deps.covers?.close();
			}
			break;
		case "all": {
			const result = await runPipeline(deps, stage);
			printResult("triage", result.triage);
			printResult("extract", result.extract);
			printResult("news", result.news);
			break;
		}
		default:
			break;
	}
	printResult("status", { ...(await pipelineCounts(deps.models)) });
	return 0;
}

if (import.meta.main) {
	main(process.argv.slice(2))
		.then((code) => process.exit(code))
		.catch((error: unknown) => {
			if (error instanceof StageLimitError) {
				console.error(error.message);
				process.exit(2);
			}
			console.error(error instanceof Error ? error.message : String(error));
			process.exit(1);
		});
}
