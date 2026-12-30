import type {
	SharedStackItemInput,
	SharedStackSummary,
} from "@updatenight/types/stack";
import { attemptFor, type SendAttempt } from "../components/composer/drafts";
import { apiPost } from "./api";

export interface StackToShare {
	description: string;
	items: SharedStackItemInput[];
	listed: boolean;
	title: string;
}

/**
 * The last try to share a stack that did not answer with success. It is kept
 * here and not in the dialog, which starts anew each time it opens.
 */
let lastTry: SendAttempt | null = null;

/**
 * Shares a stack. When the last try sent the same and got no answer, it goes
 * out with the same key, so the server answers the stack it may have made
 * already instead of making a second one.
 */
export async function shareStack(
	stack: StackToShare,
	send: (path: string, body: unknown) => Promise<SharedStackSummary> = apiPost
): Promise<SharedStackSummary> {
	const attempt = attemptFor(lastTry, JSON.stringify(stack), () =>
		crypto.randomUUID()
	);
	lastTry = attempt;
	const shared = await send("/api/stacks", { ...stack, stackKey: attempt.key });
	lastTry = null;
	return shared;
}
