/**
 * Runs the GitHub watch for its cron route. One run at a time: a slow run may
 * not meet the next one on the same libraries. Bun closes a connection that
 * sends nothing for 10 seconds, and a run can take minutes when libraries are
 * read again, so the route answers before that and the run goes on. Its counts
 * and its error always go to the server log.
 */

/** How long the caller waits for the counts, under Bun's 10 seconds. */
export const WATCH_ANSWER_MS = 8000;

export type WatchAnswer<Counts> =
	| { state: "busy" }
	| { state: "running" }
	| { counts: Counts; state: "done" };

export interface WatchRunnerDeps<Stats extends { unavailableRepos: string[] }> {
	answerMs?: number;
	log: (line: string) => void;
	run: (options: { limit?: number }) => Promise<Stats>;
}

export function createWatchRunner<Stats extends { unavailableRepos: string[] }>(
	deps: WatchRunnerDeps<Stats>
) {
	let busy = false;
	const work = async (options: { limit?: number }) => {
		try {
			// The names of gone or private repositories stay out of the answer
			// and the log.
			const { unavailableRepos: _names, ...counts } = await deps.run(options);
			deps.log(`github-watch: done ${JSON.stringify(counts)}`);
			return { counts, state: "done" as const };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			deps.log(`github-watch: failed: ${message}`);
			throw error;
		} finally {
			busy = false;
		}
	};
	return async (options: {
		limit?: number;
	}): Promise<WatchAnswer<Omit<Stats, "unavailableRepos">>> => {
		if (busy) {
			return { state: "busy" };
		}
		busy = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<{ state: "running" }>((resolve) => {
			timer = setTimeout(
				() => resolve({ state: "running" }),
				deps.answerMs ?? WATCH_ANSWER_MS
			);
		});
		try {
			return await Promise.race([work(options), late]);
		} finally {
			clearTimeout(timer);
		}
	};
}
