/**
 * Bulk scraper command line. Run from the repo root:
 *
 *   bun run bulk ingest   [--source discord|telegram|github|all] [--file result.json] [--channel news|vault] [--user <github login>]
 *   bun run bulk triage   [--limit N] [--concurrency N]
 *   bun run bulk extract  [--limit N] [--concurrency N]
 *   bun run bulk news     [--limit N] [--concurrency N]
 *   bun run bulk news-images [--limit N] [--concurrency N] [--force] [--dry-run]
 *   bun run bulk news-related [--limit N] [--dry-run]
 *   bun run bulk normalize-categories [--dry-run] [--no-ai]
 *   bun run bulk covers   [--limit N] [--concurrency N] [--only-github-cards] [--kind a,b] [--force] [--dry-run]
 *   bun run bulk all      [--limit N] [--concurrency N] [--kind discord,telegram,github,feed,trending|all]
 *   bun run bulk auto     (news feeds and YouTube-checked trending tools, then the AI stages)
 *   bun run bulk components    [--limit N] [--library <slug>] [--only-missing]
 *   bun run bulk components-ai [--limit N] [--concurrency N]
 *   bun run bulk github-watch  [--limit N]
 *   bun run bulk deals --campaign <slug> [--limit N] [--concurrency N] [--dry-run] [--no-ai]
 *   bun run bulk deal-contacts [--limit N] [--concurrency N] [--dry-run]
 *   bun run bulk status
 *   bun run bulk failures [--resolve]  (failed rows by cause; --resolve skips or retries them)
 *   bun run bulk requeue-no-name|repo-links|double-entries|entry-codes|entry-dates|entry-links|entry-texts|pictures|normalize-tags|store-pictures|replace-cards|capture-previews [--limit N] [--write]  (repairs of stored rows, see docs/ops/bulk-repairs.md; double-entries needs --merge)
 *   bun run bulk deal-invites --campaign <slug> --kind invite|reminder [--dry-run] [--out <dir>]
 *   bun run bulk outlets  [--limit N] [--dry-run]  (a publisher profile for the outlet of every news story)
 *   bun run bulk newsletter  (the newsletter tick of the server once: due drafts and sends)
 *   bun run bulk newsletter banners  (a banner for every sent issue that has none)
 *   bun run bulk newsletter test-send --to <address>  (one test email to an address of NEWSLETTER_TEST_RECIPIENTS)
 *   bun run bulk makers   [--limit N] [--dry-run]  (a publisher profile for the maker of every tool)
 *
 * deal-invites is a dry run unless both send switches are set
 * (DEALS_EMAIL_ENABLED and DEALS_EMAIL_TEMPLATE_APPROVED) and --dry-run is
 * not given: it writes OutboundEmail rows with status "dry-run" and one
 * JSON file per planned email (default in the temp folder), and sends
 * nothing. A dry run refuses a database that is not local on port 27018.
 *
 * components finds the components of every component library without AI;
 * components-ai asks Claude (subscription login only) for the libraries
 * where that found nothing; github-watch records the head commit of every
 * entry with a GitHub repository and discovers changed libraries again.
 *
 * deals looks for an active deal of the campaign on the pricing, deals and
 * blog pages of each catalog publisher and stores it as a scraped draft
 * (never published); deal-contacts stores the public business address of
 * each merchant without consent (nothing is ever sent). Both obey
 * robots.txt and wait a second between requests to one host.
 *
 * all runs triage, extract and news for discord, telegram and github rows
 * unless --kind says otherwise: the feed and trending rows belong to auto,
 * so the two can run at the same time. triage, extract and news take
 * --kind too and default to every kind.
 *
 * --source github reads the public stars of --user (default GITHUB_USERNAME).
 * "all" reads them too when a user is set, and skips them otherwise.
 *
 * Every stage can be stopped and run again without duplicates. Exit code 2
 * means every Claude account is at its limit; the message says until when.
 */
import { errorMessage } from "../error-text.ts";
import {
	runComponentsAi,
	runComponentsStage,
	runGithubWatchStage,
} from "./components.ts";
import { runCovers } from "./covers.ts";
import { runDealContacts, runDeals } from "./deals.ts";
import { loadDealsDeps } from "./deals-deps.ts";
import { connectPipeline, StageLimitError } from "./deps.ts";
import { runExtract } from "./extract.ts";
import { isValidGithubLogin } from "./github-stars-source.ts";
import { type IngestSource, runIngest } from "./ingest.ts";
import {
	BULK_ALL_DEFAULT_KINDS,
	parseShareKinds,
	pipelineCounts,
} from "./job.ts";
import { runNews } from "./news.ts";
import { loadNewsImageDeps } from "./news-image.ts";
import { runNewsImages } from "./news-images.ts";
import { runNewsRelated } from "./news-related.ts";
import { runNormalizeCategories } from "./normalize-categories.ts";
import { runPipeline } from "./pipeline.ts";
import type { ShareKind } from "./shares.ts";
import { runStandaloneCommand } from "./standalone-commands.ts";
import { runTriage } from "./triage.ts";

const COMMANDS = [
	"ingest",
	"triage",
	"extract",
	"news",
	"news-images",
	"news-related",
	"normalize-categories",
	"covers",
	"all",
	"auto",
	"components",
	"components-ai",
	"github-watch",
	"deals",
	"deal-contacts",
	"status",
] as const;
type Command = (typeof COMMANDS)[number];

/** The AI stage commands whose --kind names share kinds, not entry kinds. */
const STAGE_COMMANDS: readonly Command[] = ["all", "triage", "extract", "news"];

const LIBRARY_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface CliArgs {
	/** deals: the campaign slug (--campaign 12-12-2026). */
	campaign?: string;
	channel?: string;
	command: Command;
	concurrency?: number;
	dryRun: boolean;
	file?: string;
	force: boolean;
	/** covers: only these entry kinds (--kind tool,skill). */
	kinds?: string[];
	library?: string;
	limit?: number;
	/** deals, normalize-categories: without the AI step (--no-ai). */
	noAi: boolean;
	/** covers: only entries with a GitHub card, no cover or a pending one. */
	onlyGithubCards?: boolean;
	onlyMissing: boolean;
	/** all, triage, extract, news: only rows of these share kinds. */
	shareKinds?: ShareKind[];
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

/** --kind: share kinds for the AI stages, entry kinds for covers. */
function setKinds(args: CliArgs, value: string | undefined): void {
	if (STAGE_COMMANDS.includes(args.command)) {
		args.shareKinds = parseShareKinds(value);
	} else {
		args.kinds = coverKinds(value);
	}
}

function campaignSlug(value: string | undefined): string {
	if (!(value && LIBRARY_SLUG_RE.test(value))) {
		throw new Error("--campaign needs a campaign slug, e.g. 12-12-2026");
	}
	return value;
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
		throw new Error(
			`Usage: bun run bulk <${[...COMMANDS, "deal-invites"].join("|")}> [options]`
		);
	}
	const args: CliArgs = {
		command: command as Command,
		dryRun: false,
		force: false,
		noAi: false,
		onlyMissing: false,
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
			case "--force":
				args.force = true;
				break;
			case "--library":
				if (!(value && LIBRARY_SLUG_RE.test(value))) {
					throw new Error("--library needs a library slug");
				}
				args.library = value;
				i++;
				break;
			case "--only-missing":
				args.onlyMissing = true;
				break;
			// covers stage flags
			case "--only-github-cards":
				args.onlyGithubCards = true;
				break;
			case "--kind":
				setKinds(args, value);
				i++;
				break;
			// deals stage flags
			case "--campaign":
				args.campaign = campaignSlug(value);
				i++;
				break;
			case "--no-ai":
				args.noAi = true;
				break;
			default:
				throw new Error(`Unknown option ${flag}`);
		}
	}
	checkSourceFlags(args);
	if (args.command === "deals" && !args.campaign) {
		throw new Error("deals needs --campaign <slug>");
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

/** The component library stages. Returns false for every other command. */
async function runComponentCommand(
	args: CliArgs,
	deps: Awaited<ReturnType<typeof connectPipeline>>
): Promise<boolean> {
	switch (args.command) {
		case "components": {
			const { discovery, legacy } = await runComponentsStage(deps, {
				library: args.library,
				limit: args.limit,
				onlyMissing: args.onlyMissing,
			});
			printResult("components", {
				libraries: discovery.libraries.length,
				...discovery.bySource,
				failed: discovery.errors.length,
				legacyLinked: legacy.linked.length,
				legacyNotLinked: legacy.total - legacy.linked.length,
			});
			return true;
		}
		case "components-ai":
			printResult(
				"components-ai",
				await runComponentsAi(deps, {
					limit: args.limit,
					concurrency: args.concurrency,
				})
			);
			return true;
		case "github-watch": {
			const { unavailableRepos, ...counts } = await runGithubWatchStage(deps, {
				limit: args.limit,
			});
			printResult("github-watch", counts);
			for (const repo of unavailableRepos) {
				console.log(`github-watch: gone or private ${repo}`);
			}
			return true;
		}
		default:
			return false;
	}
}

/** The deals stages. Returns false for every other command. */
async function runDealsCommand(args: CliArgs): Promise<boolean> {
	if (args.command === "deals") {
		const deps = await loadDealsDeps({ ai: !args.noAi, stage: "deals" });
		printResult(
			"deals",
			await runDeals(deps, {
				campaign: args.campaign ?? "",
				concurrency: args.concurrency,
				dryRun: args.dryRun,
				limit: args.limit,
			})
		);
		return true;
	}
	if (args.command === "deal-contacts") {
		const deps = await loadDealsDeps({ ai: false, stage: "deal-contacts" });
		printResult(
			"deal-contacts",
			await runDealContacts(deps, {
				concurrency: args.concurrency,
				dryRun: args.dryRun,
				limit: args.limit,
			})
		);
		return true;
	}
	return false;
}

async function main(argv: readonly string[]): Promise<number> {
	const standalone = await runStandaloneCommand(argv);
	if (standalone !== null) {
		return standalone;
	}
	const args = parseCliArgs(argv);
	if (await runDealsCommand(args)) {
		return 0;
	}
	const deps = await connectPipeline(args.dryRun);
	if (await runComponentCommand(args, deps)) {
		return 0;
	}
	const stage = {
		limit: args.limit,
		concurrency: args.concurrency,
		kinds: args.shareKinds,
	};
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
		case "news-images":
			printResult(
				"news-images",
				await runNewsImages(deps, await loadNewsImageDeps(), {
					...stage,
					dryRun: args.dryRun,
					force: args.force,
				})
			);
			break;
		case "news-related":
			printResult(
				"news-related",
				await runNewsRelated(deps, { limit: args.limit, dryRun: args.dryRun })
			);
			break;
		case "normalize-categories":
			printResult(
				"normalize-categories",
				await runNormalizeCategories(deps, args)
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
		case "auto": {
			const { runAutoScrapeCommand } = await import("../auto/command.ts");
			const code = await runAutoScrapeCommand(deps);
			printResult("status", { ...(await pipelineCounts(deps.models)) });
			return code;
		}
		case "all": {
			const result = await runPipeline(deps, {
				...stage,
				kinds: args.shareKinds ?? BULK_ALL_DEFAULT_KINDS,
			});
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
			console.error(errorMessage(error));
			process.exit(1);
		});
}
