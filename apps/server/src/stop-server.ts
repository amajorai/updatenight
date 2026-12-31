import { type ServerStop, serverStop } from "@updatenight/config/server-stop";
import { sleep } from "bun";

/**
 * Ends the server cleanly on SIGTERM, which every release sends to the old
 * one. The jobs take nothing new (server-stop.ts in @updatenight/config).
 * The server answers for a moment longer, because requests may still be sent
 * its way while the new one takes over, and then takes no more. It ends once
 * the running requests and the job steps in hand are done.
 *
 * Docker kills a container that is still there after its stop time, so all
 * of this has a limit below that (docs/ops/deploys.md).
 */

/** Docker waits 10 seconds unless the service has its own stop time. */
const DEFAULT_LIMIT_MS = 8000;
const LONGEST_LISTEN_MS = 3000;
const LOOK_MS = 50;

export interface StopTimes {
	/** The most the whole stop may take. */
	limitMs: number;
	/** How long new requests are still answered. */
	listenMs: number;
}

/** What of Bun's server the stop needs. */
export interface StoppableServer {
	readonly pendingRequests: number;
	stop: () => Promise<void>;
}

export function stopTimes(
	source: Record<string, string | undefined>
): StopTimes {
	const set = Number(source.SERVER_STOP_MS);
	const limitMs = Number.isFinite(set) && set > 0 ? set : DEFAULT_LIMIT_MS;
	return { limitMs, listenMs: Math.min(LONGEST_LISTEN_MS, limitMs / 2) };
}

const log = (line: string) => console.info(`[server] ${line}`);

/** Stops the server and answers the exit code: 1 when a job step was cut. */
export async function stopServer(
	server: StoppableServer,
	times: StopTimes,
	stop: ServerStop = serverStop
): Promise<number> {
	const end = Date.now() + times.limitMs;
	stop.begin();
	log("stopping: no new jobs, the ones in hand are finished");
	await sleep(times.listenMs);
	// Its promise also waits for idle connections, so the requests are counted.
	server.stop().catch(() => undefined);
	while (
		Date.now() < end &&
		(server.pendingRequests > 0 || stop.inHand().length > 0)
	) {
		await sleep(LOOK_MS);
	}
	if (server.pendingRequests > 0) {
		log(`stopped with ${server.pendingRequests} requests still running`);
	}
	const cut = stop.inHand();
	if (cut.length > 0) {
		log(`stopped in the middle of: ${cut.join(", ")}`);
		return 1;
	}
	log("stopped, nothing left in hand");
	return 0;
}

/** Stops the server on SIGTERM. A second signal changes nothing. */
export function stopOnSignal(
	server: StoppableServer,
	times: StopTimes = stopTimes(process.env)
): void {
	let begun = false;
	process.on("SIGTERM", () => {
		if (begun) {
			return;
		}
		begun = true;
		stopServer(server, times).then(
			(code) => process.exit(code),
			(error: unknown) => {
				console.error("[server] the stop failed:", error);
				process.exit(1);
			}
		);
	});
}
