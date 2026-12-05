/**
 * How an automatic run runs a sweep (outlets of stories, makers of tools):
 * its result is saved on the job when it changed anything, and it never
 * fails the run. A profile is extra, and the next run tries again.
 */
import { errorMessage } from "../error-text.ts";
import type { SweepCounts } from "../outlets/sweep-parts.ts";

export async function runSweepStep<Result extends Pick<SweepCounts, "linked">>(
	name: string,
	sweep: () => Promise<Result>,
	write: (fields: Record<string, unknown>) => Promise<void>,
	log: (line: string) => void,
	/** Whether the sweep changed anything; by default, whether it linked a row. */
	changed: (result: Result) => boolean = (result) => result.linked > 0
): Promise<Result | undefined> {
	try {
		const result = await sweep();
		if (!changed(result)) {
			return;
		}
		await write({ [`stats.${name}`]: result });
		return result;
	} catch (error) {
		log(`auto scrape: ${name} failed: ${errorMessage(error)}`);
		return;
	}
}
