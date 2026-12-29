import { hash, PublicWriteLimitError, reserve } from "../write-budgets.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

interface Budget {
	limit: number;
	/** How long one window is. */
	windowMs: number;
}

/**
 * What one person may do. New conversations are the narrow one: they are how
 * unwanted messages reach people who never asked for them.
 */
export const MESSAGE_LIMITS = {
	/** Accept, delete, block, unblock and settings. */
	change: [{ limit: 240, windowMs: HOUR_MS }],
	conversation: [{ limit: 10, windowMs: DAY_MS }],
	message: [
		{ limit: 12, windowMs: MINUTE_MS },
		{ limit: 500, windowMs: DAY_MS },
	],
} as const satisfies Record<string, readonly Budget[]>;

export type MessageLimitKind = keyof typeof MESSAGE_LIMITS;

/** New conversations of everybody together in one day. */
export const NEW_CONVERSATIONS_PER_DAY = 5000;

/**
 * Counts one write of a person and says whether they are over a limit. The
 * counters are shared by every server (public_write_budgets) and hold a hash
 * of the user id, never a message.
 */
export async function overMessageLimit(
	kind: MessageLimitKind,
	userId: string,
	take: typeof reserve = reserve,
	now = Date.now()
): Promise<boolean> {
	const identity = hash(`user:${userId}`);
	try {
		for (const { limit, windowMs } of MESSAGE_LIMITS[kind]) {
			const window = Math.floor(now / windowMs);
			await take(
				`dm-${kind}:${windowMs}:${identity}:${window}`,
				limit,
				new Date((window + 2) * windowMs)
			);
		}
		if (kind === "conversation") {
			const day = Math.floor(now / DAY_MS);
			await take(
				`dm-conversation:global:${day}`,
				NEW_CONVERSATIONS_PER_DAY,
				new Date((day + 2) * DAY_MS)
			);
		}
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}
