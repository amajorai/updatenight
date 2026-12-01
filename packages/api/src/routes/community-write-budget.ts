import {
	admitCommunityWrite,
	type CommunityWriteKind,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";

// True when the user's hourly budget or the global daily budget for this kind
// of community write is used up. The create handlers answer 429 then.
export async function overWriteBudget(
	kind: CommunityWriteKind,
	userId: string
): Promise<boolean> {
	try {
		await admitCommunityWrite(kind, userId);
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

export const TOO_MANY_WRITES = { error: "Too many requests" } as const;
