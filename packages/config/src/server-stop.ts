/**
 * How the jobs inside the API server end when the server has to stop.
 *
 * A release starts the new server and sends the old one SIGTERM
 * (apps/server/src/stop-server.ts). From then on no job starts, a job that
 * sends many things stops between two of them, and the server ends once the
 * steps in hand are done.
 *
 * `hold` is for a step that must not be cut: one that sends something and
 * then writes down that it was sent. A job that can simply be done again
 * (an import, a count, a check) is not held, so it never delays a release.
 */

export interface ServerStop {
	/** The server stops: no new step, and every wait ends now. */
	begin: () => void;
	/** Runs a step the server waits for before it ends. */
	hold: <T>(name: string, work: () => Promise<T>) => Promise<T>;
	/** The names of the steps that still run. */
	inHand: () => string[];
	/** setTimeout for a job: once the server stops, the job does not start. */
	setTimer: (work: () => void, ms: number) => ReturnType<typeof setTimeout>;
	/** A wait inside a job. It ends early when the server stops. */
	sleep: (ms: number) => Promise<void>;
	/** Whether the server is stopping: do not take the next thing. */
	stopping: () => boolean;
}

export function createServerStop(): ServerStop {
	let stopped = false;
	const steps = new Set<{ name: string }>();
	const waits = new Set<() => void>();
	return {
		begin: () => {
			stopped = true;
			for (const wake of waits) {
				wake();
			}
		},
		hold: async (name, work) => {
			const step = { name };
			steps.add(step);
			try {
				return await work();
			} finally {
				steps.delete(step);
			}
		},
		inHand: () => [...steps].map(({ name }) => name),
		setTimer: (work, ms) =>
			setTimeout(() => {
				if (!stopped) {
					work();
				}
			}, ms),
		sleep: (ms) =>
			new Promise((resolve) => {
				if (stopped) {
					resolve();
					return;
				}
				const wake = () => {
					clearTimeout(timer);
					waits.delete(wake);
					resolve();
				};
				const timer = setTimeout(wake, ms);
				waits.add(wake);
			}),
		stopping: () => stopped,
	};
}

/** The one of this process. */
export const serverStop: ServerStop = createServerStop();
