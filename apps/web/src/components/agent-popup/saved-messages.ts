import type { UIMessage } from "ai";

function sameTurns(a: UIMessage[], b: UIMessage[]): boolean {
	return a.length === b.length && a.at(-1)?.id === b.at(-1)?.id;
}

/**
 * The messages to show when the saved chat arrives. `before` is what was
 * shown when it was asked for: a question sent since then is newer than the
 * saved chat and stays.
 */
export function withSavedMessages(
	current: UIMessage[],
	before: UIMessage[],
	saved: UIMessage[]
): UIMessage[] {
	return sameTurns(current, before) && !sameTurns(current, saved)
		? saved
		: current;
}
