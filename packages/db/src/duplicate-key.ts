/** The code MongoDB answers when a write runs into a unique index. */
export const DUPLICATE_KEY_CODE = 11_000;

/**
 * Whether a thrown value is MongoDB's duplicate key error, so a caller can
 * treat "already stored" as an answer instead of a failure. Anything that is
 * not an object with that code (null included) is not.
 */
export function isDuplicateKeyError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === DUPLICATE_KEY_CODE
	);
}

/**
 * Whether a thrown value is a duplicate key error of the dedupe keys index
 * of entries: the same product written twice, not a taken slug.
 */
export function isDedupeKeyConflict(error: unknown): boolean {
	if (!isDuplicateKeyError(error)) {
		return false;
	}
	const { keyPattern, message } = error as {
		keyPattern?: Record<string, unknown>;
		message?: string;
	};
	return keyPattern
		? "dedupeKeys" in keyPattern
		: (message ?? "").includes("dedupeKeys");
}
