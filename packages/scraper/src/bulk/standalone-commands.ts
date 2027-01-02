/**
 * The commands of the bulk command line that run without the Claude pool:
 * the ones that need only the database, and the repairs of stored rows.
 */
import { parseNamedMerges } from "@updatenight/db/dedupe-named";
import {
	parseDealInviteArgs,
	runDealInvitesCommand,
} from "../deal-invites/command.ts";
import type { PictureCommandOptions } from "../directory-gaps/picture-jobs.ts";
import { runMakerBackfill } from "../makers/backfill.ts";
import { runOutletBackfill } from "../outlets/backfill.ts";
import type { SweepOptions } from "../outlets/sweep-parts.ts";
import type { StorePicturesOptions } from "./app-store-pictures.ts";
import type { Model } from "./deps.ts";
import type { DoubleEntriesOptions } from "./double-entries.ts";
import type { EntryRepairOptions } from "./entry-repairs.ts";
import type { EntryTextsOptions } from "./entry-texts.ts";
import {
	parseNormalizeTagsArgs,
	runNormalizeTagsCommand,
} from "./normalize-tags.ts";
import type { PicturesOptions } from "./pictures.ts";

/**
 * The database package, before it connects. A command that only reports
 * leaves the collections and indexes as they are. That setting is for the
 * whole process, so it is made here and never in a job that the cron routes
 * of the running server share.
 */
async function loadDatabase(write = false) {
	const db = await import("@updatenight/db");
	if (!write) {
		db.leaveIndexesAlone();
	}
	return db;
}

/** The number after a flag: the next word, taken from the same iterator. */
function takeLimit(flags: Iterator<string>, flag = "--limit"): number {
	const limit = Number(flags.next().value);
	if (!(Number.isInteger(limit) && limit > 0)) {
		throw new Error(`${flag} needs a positive whole number`);
	}
	return limit;
}

/** The flags of a sweep command (outlets, makers), `--dry-run` and `--limit N`. */
export function parseSweepArgs(
	command: string,
	argv: readonly string[]
): SweepOptions {
	const options: SweepOptions = {};
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--dry-run") {
			options.dryRun = true;
		} else if (flag === "--limit") {
			options.limit = takeLimit(flags);
		} else {
			throw new Error(`Unknown flag for ${command}: ${flag}`);
		}
	}
	return options;
}

/**
 * The flags of a repair, which only reports without `--write`: `--limit N`,
 * for pictures `--external` and `--slug a,b`, for entry-texts `--preview`.
 */
export function parseRepairArgs(
	command: string,
	argv: readonly string[]
): EntryTextsOptions & PicturesOptions {
	const options: EntryTextsOptions & PicturesOptions = {};
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--write") {
			options.write = true;
		} else if (flag === "--limit") {
			options.limit = takeLimit(flags);
		} else if (flag === "--external" && command === "pictures") {
			options.external = true;
		} else if (flag === "--preview" && command === "entry-texts") {
			options.preview = true;
		} else if (flag === "--slug" && command === "pictures") {
			const slugs = String(flags.next().value ?? "")
				.split(",")
				.filter(Boolean);
			if (slugs.length === 0 || slugs.some((slug) => slug.startsWith("-"))) {
				throw new Error("--slug needs one slug or a comma list");
			}
			options.slugs = slugs;
		} else {
			throw new Error(`Unknown flag for ${command}: ${flag}`);
		}
	}
	return options;
}

/** The flags of `double-entries`: `--merge keep=repeat+repeat,...` and `--write`. */
export function parseDoubleEntriesArgs(
	argv: readonly string[]
): DoubleEntriesOptions {
	let merge: string | undefined;
	let write = false;
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--write") {
			write = true;
		} else if (flag === "--merge") {
			merge = String(flags.next().value ?? "");
		} else {
			throw new Error(`Unknown flag for double-entries: ${flag}`);
		}
	}
	return { merges: parseNamedMerges(merge ?? ""), write };
}

/** The flags of `store-pictures`: `--write`, and `--skip N` and `--limit N` for a part. */
export function parseStorePicturesArgs(
	argv: readonly string[]
): StorePicturesOptions {
	const options: StorePicturesOptions = {};
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--write") {
			options.write = true;
		} else if (flag === "--limit") {
			options.limit = takeLimit(flags);
		} else if (flag === "--skip") {
			options.skip = takeLimit(flags, "--skip");
		} else {
			throw new Error(`Unknown flag for store-pictures: ${flag}`);
		}
	}
	return options;
}

/** The flags of a picture backfill: `--write`, `--limit N` and `--undo`. */
export function parsePictureJobArgs(
	command: string,
	argv: readonly string[]
): PictureCommandOptions {
	const options: PictureCommandOptions = {};
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--write") {
			options.write = true;
		} else if (flag === "--undo") {
			options.undo = true;
		} else if (flag === "--limit") {
			options.limit = takeLimit(flags);
		} else {
			throw new Error(`Unknown flag for ${command}: ${flag}`);
		}
	}
	return options;
}

/** The sweeps: each fills in what the rows stored earlier do not have yet. */
const SWEEPS: Record<
	string,
	(options: SweepOptions) => Promise<{ errors: number }>
> = {
	// The outlet of every news story.
	outlets: runOutletBackfill,
	// The maker of every tool that is not a component.
	makers: runMakerBackfill,
	// Every picture and video of the sources read before the media lists.
	"media-backfill": async (options) => {
		const { runMediaBackfill } = await import("./media-backfill.ts");
		return await runMediaBackfill(options);
	},
	// The size of every stored video that has none.
	"video-shapes": async (options) => {
		const { runVideoShapes } = await import("./video-shapes.ts");
		return await runVideoShapes(options);
	},
};

type EntryRepair = (
	Entry: Model,
	options: EntryRepairOptions,
	log: (line: string) => void
) => Promise<{ errors: number }>;

/** The repairs of stored entries that need only the database. */
const ENTRY_REPAIRS: Record<string, () => Promise<EntryRepair>> = {
	"entry-codes": async () => (await import("./entry-repairs.ts")).runEntryCodes,
	"entry-dates": async () => (await import("./entry-repairs.ts")).runEntryDates,
	"entry-links": async () => (await import("./entry-repairs.ts")).runEntryLinks,
	"repo-links": async () => (await import("./repo-links.ts")).runRepoLinks,
};

async function runEntryRepair(
	command: string,
	load: () => Promise<EntryRepair>,
	argv: readonly string[]
): Promise<number> {
	const options = parseRepairArgs(command, argv);
	const { connectMongo, Entry } = await loadDatabase(options.write);
	const repair = await load();
	await connectMongo();
	const { errors } = await repair(Entry, options, (line) => console.log(line));
	return errors > 0 ? 1 : 0;
}

/** `failures [--resolve]`: true with --resolve, false without. */
export function parseFailuresArgs(argv: readonly string[]): boolean {
	for (const flag of argv) {
		if (flag !== "--resolve") {
			throw new Error(`Unknown flag for failures: ${flag}`);
		}
	}
	return argv.length > 0;
}

/** Merges only the double entries that are named (bulk/double-entries.ts). */
async function runNamedDoubles(argv: readonly string[]): Promise<number> {
	const options = parseDoubleEntriesArgs(argv);
	const { connectMongo } = await loadDatabase(options.write);
	const { doubleEntryStore, runDoubleEntries } = await import(
		"./double-entries.ts"
	);
	await connectMongo();
	const { refused } = await runDoubleEntries(
		doubleEntryStore,
		options,
		(line) => console.log(line)
	);
	return refused > 0 ? 1 : 0;
}

/** Runs `argv` when it is one of these commands; null for every other. */
export async function runStandaloneCommand(
	argv: readonly string[]
): Promise<number | null> {
	const [command = "", ...rest] = argv;
	if (command === "deal-invites") {
		await runDealInvitesCommand(parseDealInviteArgs(rest));
		return 0;
	}
	if (command === "newsletter") {
		// The newsletter tick of the server, once (newsletter/command.ts).
		const { runNewsletterCommand } = await import("../newsletter/command.ts");
		return await runNewsletterCommand(rest);
	}
	if (command === "failures") {
		// The failed rows of the bulk pipeline by cause (bulk/failures.ts).
		const resolve = parseFailuresArgs(rest);
		const { connectMongo, RawSource } = await loadDatabase(resolve);
		const { runFailures } = await import("./failures.ts");
		await connectMongo();
		await runFailures(RawSource, { resolve }, (line) => console.log(line));
		return 0;
	}
	if (command === "requeue-no-name") {
		const options = parseRepairArgs(command, rest);
		const { connectMongo, RawSource } = await loadDatabase(options.write);
		const { runRequeueNoName } = await import("./requeue-no-name.ts");
		await connectMongo();
		await runRequeueNoName(RawSource, options, (line) => console.log(line));
		return 0;
	}
	const repair = Object.hasOwn(ENTRY_REPAIRS, command)
		? ENTRY_REPAIRS[command]
		: undefined;
	if (repair) {
		return await runEntryRepair(command, repair, rest);
	}
	if (command === "entry-texts") {
		// Published entries without a text, by the AI (bulk/entry-texts.ts).
		const options = parseRepairArgs(command, rest);
		await loadDatabase(options.write);
		const { loadPipelineDeps } = await import("./deps.ts");
		const { runEntryTexts } = await import("./entry-texts.ts");
		const { errors } = await runEntryTexts(await loadPipelineDeps(), options);
		return errors > 0 ? 1 : 0;
	}
	if (command === "double-entries") {
		return await runNamedDoubles(rest);
	}
	if (command === "pictures") {
		const options = parseRepairArgs(command, rest);
		await loadDatabase(options.write);
		const { runPicturesCommand } = await import("./pictures.ts");
		return await runPicturesCommand(options);
	}
	if (command === "store-pictures") {
		const options = parseStorePicturesArgs(rest);
		await loadDatabase(options.write);
		const { runStorePicturesCommand } = await import("./app-store-pictures.ts");
		return await runStorePicturesCommand(options);
	}
	if (command === "replace-cards" || command === "capture-previews") {
		const options = parsePictureJobArgs(command, rest);
		await loadDatabase(options.write);
		const { runPictureCommand } = await import(
			"../directory-gaps/picture-jobs.ts"
		);
		return await runPictureCommand(command, options);
	}
	if (command === "normalize-tags") {
		// Stored tags and topics into their main form (bulk/normalize-tags.ts).
		const options = parseNormalizeTagsArgs(rest);
		const { connectMongo, Entry, Follow, News } = await loadDatabase(
			options.write
		);
		await connectMongo();
		await runNormalizeTagsCommand(
			{ log: (line) => console.log(line), models: { Entry, Follow, News } },
			options
		);
		return 0;
	}
	const sweep = Object.hasOwn(SWEEPS, command) ? SWEEPS[command] : undefined;
	if (sweep) {
		const options = parseSweepArgs(command, rest);
		await loadDatabase(!options.dryRun);
		const result = await sweep(options);
		console.log(`${command}: ${JSON.stringify(result)}`);
		return result.errors > 0 ? 1 : 0;
	}
	return null;
}
