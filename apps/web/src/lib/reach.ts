import { connectionMessage } from "./offline/online";

const NOT_REACHED = "Could not reach Update Night. Try again.";

/**
 * Like fetch. A lost connection throws words a person can read, not the
 * browser's own ("Failed to fetch").
 */
export async function reach(
	url: string,
	init?: RequestInit
): Promise<Response> {
	try {
		return await fetch(url, init);
	} catch {
		throw new Error(connectionMessage(NOT_REACHED));
	}
}

/**
 * Waits for a call of the auth client. It hands back refusals as `error`, but
 * throws when the connection is lost: that comes back as `error` here too.
 */
export async function answered<T>(
	call: Promise<T>
): Promise<T | { data: null; error: { message: string } }> {
	try {
		return await call;
	} catch {
		return { data: null, error: { message: connectionMessage(NOT_REACHED) } };
	}
}
