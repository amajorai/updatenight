/**
 * The newsletter from the command line. Plain `bun run bulk newsletter` runs
 * one newsletter tick, the same tick the server runs every few minutes
 * (scheduler.ts). It makes the drafts that are due, starts the due sends
 * when the send path is open, waits for every send it started, and prints
 * what happened. Exit code 0 when every send finished or nothing was due, 1
 * otherwise.
 *
 * With `test-send --to <address>` it sends one internal test email instead
 * (internal-test-send.ts), and nothing to readers.
 */
import { connectMongo } from "@updatenight/db";
import { sendBlockers } from "./automation.ts";
import { runInternalTestSend } from "./internal-test-send.ts";
import { settleSends } from "./run.ts";
import { newsletterTick, releaseNewsletterLease } from "./scheduler.ts";

function list(values: string[]): string {
	return values.length > 0 ? values.join(", ") : "none";
}

export async function runNewsletterCommand(
	argv: readonly string[]
): Promise<number> {
	const [command, ...rest] = argv;
	if (command === "test-send") {
		return await runInternalTestSend(rest);
	}
	if (argv.length > 0) {
		throw new Error(
			`newsletter takes no options other than test-send --to <address>, got ${argv.join(" ")}`
		);
	}
	await connectMongo();
	const report = await newsletterTick(process.env, (line) => console.log(line));
	if (!report) {
		console.log("newsletter: another server holds the newsletter lease");
		return 0;
	}
	console.log(
		`newsletter: drafts made ${list(report.made)}, skipped for too few picks ${list(report.skippedEmpty)}, sends started ${list(report.started)}, resumed ${list(report.resumed)}, import confirmations sent ${report.importConfirmations}`
	);
	const blockers = sendBlockers();
	if (blockers.length > 0) {
		console.log(`newsletter: nothing is delivered, ${blockers.join("; ")}`);
	}
	const runs = await settleSends();
	await releaseNewsletterLease();
	for (const run of runs) {
		console.log(
			`newsletter: run ${run.outcome}, sent ${run.sent}, failed ${run.failed}, left out ${run.dropped}`
		);
	}
	return runs.every((run) => run.outcome === "sent") ? 0 : 1;
}
