/**
 * Bulk scraper command line. Run from the repo root:
 *
 *   bun run bulk ingest   [--source discord|telegram|all] [--file result.json] [--channel news|vault]
 *   bun run bulk triage   [--limit N] [--concurrency N]
 *   bun run bulk extract  [--limit N] [--concurrency N]
 *   bun run bulk news     [--limit N] [--concurrency N]
 *   bun run bulk normalize-categories [--dry-run]
 *   bun run bulk all      [--limit N] [--concurrency N]
 *   bun run bulk status
 *
 * Every stage can be stopped and run again: finished items are not redone
 * and nothing is duplicated. Exit code 2 means every Claude subscription
 * account is at its limit; the message says when to run again.
 */
import { loadPipelineDeps, StageLimitError } from "./deps.ts";
import { runExtract } from "./extract.ts";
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
	limit?: number;
	source: IngestSource;
}

function positiveInt(flag: string, value: string | undefined): number {
	const parsed = Number(value);
	if (!(Number.isInteger(parsed) && parsed > 0)) {
		throw new Error(`${flag} needs a positive whole number`);
	}
	return parsed;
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
				if (value !== "discord" && value !== "telegram" && value !== "all") {
					throw new Error("--source must be discord, telegram or all");
				}
				args.source = value;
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
			case "--dry-run":
				args.dryRun = true;
				break;
			default:
				throw new Error(`Unknown option ${flag}`);
		}
	}
	if (args.file && args.source !== "telegram") {
		throw new Error(
			"--file reads a Telegram export: use it with --source telegram"
		);
	}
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
