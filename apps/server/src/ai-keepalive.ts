/**
 * Keeps a chat stream's connection open while nothing else is sent.
 *
 * A subagent task the answer waits on can take a minute without a byte on
 * the wire. Bun closes a connection that sends nothing for 10 seconds (its
 * default idle timeout), and the page then sees the answer fail although
 * the task finishes on the server. A small transient data part every few
 * seconds keeps the connection busy; the page does not keep it in the
 * message, so nothing is saved or shown.
 */

export const KEEPALIVE_PART = "data-keepalive";
export const KEEPALIVE_INTERVAL_MS = 5000;

interface KeepaliveWriter {
	write(part: {
		type: typeof KEEPALIVE_PART;
		data: null;
		transient: true;
	}): void;
}

/** Starts the beat and answers the function that stops it (safe to call twice). */
export function startKeepalive(
	writer: KeepaliveWriter,
	signal: AbortSignal,
	intervalMs = KEEPALIVE_INTERVAL_MS
): () => void {
	let timer: ReturnType<typeof setInterval> | null = null;
	const stop = () => {
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		signal.removeEventListener("abort", stop);
	};
	if (signal.aborted) {
		return stop;
	}
	timer = setInterval(() => {
		try {
			writer.write({ type: KEEPALIVE_PART, data: null, transient: true });
		} catch {
			// The stream is already closed.
			stop();
		}
	}, intervalMs);
	signal.addEventListener("abort", stop);
	return stop;
}
