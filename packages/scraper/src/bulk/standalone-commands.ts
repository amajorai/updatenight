/**
 * The commands of the bulk command line that need only the database: not
 * the Claude pool, and not the page fetchers of the AI stages.
 */
import {
	parseDealInviteArgs,
	runDealInvitesCommand,
} from "../deal-invites/command.ts";
import { runOutletBackfill } from "../outlets/backfill.ts";

/** The flags of the outlets command, `--dry-run` and `--limit N`. */
export function parseOutletArgs(argv: readonly string[]) {
	const options: { dryRun?: boolean; limit?: number } = {};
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
			throw new Error(`Unknown flag for outlets: ${flag}`);
		}
	}
	return options;
}

/** Runs `argv` when it is one of these commands; null for every other. */
export async function runStandaloneCommand(
	argv: readonly string[]
): Promise<number | null> {
	if (argv[0] === "deal-invites") {
		await runDealInvitesCommand(parseDealInviteArgs(argv.slice(1)));
		return 0;
	}
	if (argv[0] === "outlets") {
		// Gives every news story without an outlet its publisher profile.
		const result = await runOutletBackfill(parseOutletArgs(argv.slice(1)));
		console.log(`outlets: ${JSON.stringify(result)}`);
		return result.errors > 0 ? 1 : 0;
	}
	return null;
}
