/**
 * The commands of the bulk command line that need only the database: not
 * the Claude pool, and not the page fetchers of the AI stages.
 */
import {
	parseDealInviteArgs,
	runDealInvitesCommand,
} from "../deal-invites/command.ts";
import { runMakerBackfill } from "../makers/backfill.ts";
import { runOutletBackfill } from "../outlets/backfill.ts";
import type { SweepOptions } from "../outlets/sweep-parts.ts";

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
			// The number is the next word, so it is taken from the same iterator.
			const limit = Number(flags.next().value);
			if (!(Number.isInteger(limit) && limit > 0)) {
				throw new Error("--limit needs a positive whole number");
			}
			options.limit = limit;
		} else {
			throw new Error(`Unknown flag for ${command}: ${flag}`);
		}
	}
	return options;
}

/** The sweeps: each links the rows that have no publisher profile yet. */
const SWEEPS: Record<
	string,
	(options: SweepOptions) => Promise<{ errors: number }>
> = {
	// The outlet of every news story.
	outlets: runOutletBackfill,
	// The maker of every tool that is not a component.
	makers: runMakerBackfill,
};

/** `failures [--resolve]`: true with --resolve, false without. */
export function parseFailuresArgs(argv: readonly string[]): boolean {
	for (const flag of argv) {
		if (flag !== "--resolve") {
			throw new Error(`Unknown flag for failures: ${flag}`);
		}
	}
	return argv.length > 0;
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
		const { connectMongo, RawSource } = await import("@updatenight/db");
		const { runFailures } = await import("./failures.ts");
		await connectMongo();
		await runFailures(RawSource, { resolve }, (line) => console.log(line));
		return 0;
	}
	const sweep = Object.hasOwn(SWEEPS, command) ? SWEEPS[command] : undefined;
	if (sweep) {
		const result = await sweep(parseSweepArgs(command, rest));
		console.log(`${command}: ${JSON.stringify(result)}`);
		return result.errors > 0 ? 1 : 0;
	}
	return null;
}
