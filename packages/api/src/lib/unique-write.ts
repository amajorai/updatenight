import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";

/** What a write gave back, or that another document has its unique value. */
export type UniqueWrite<T> = { taken: false; value: T } | { taken: true };

/**
 * Runs a write that may run into a unique index, so the route can say what is
 * taken instead of answering 500. `isTaken` tells which errors count; any
 * other error is thrown on.
 */
export async function uniqueWrite<T>(
	write: () => T,
	isTaken: (error: unknown) => boolean = isDuplicateKeyError
): Promise<UniqueWrite<Awaited<T>>> {
	try {
		return { taken: false, value: await write() };
	} catch (error) {
		if (isTaken(error)) {
			return { taken: true };
		}
		throw error;
	}
}
