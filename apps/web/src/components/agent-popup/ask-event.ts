import { CHAT_QUESTION_MAX_LENGTH } from "@updatenight/types/agent";

/** Asks the Update Night chat a question from elsewhere on the page. */
const ASK_EVENT = "un:ask-agent";

/** The longest question the composer dock sends: what the server takes. */
export const ASK_MAX_LENGTH = CHAT_QUESTION_MAX_LENGTH;

/** A question on its way to the chat, which may still be loading. */
export interface AskedQuestion {
	/** Counts up, so the same words twice are two questions. */
	id: number;
	text: string;
}

/** The question as it is sent, or null when there is none. */
export function questionOf(text: unknown): string | null {
	if (typeof text !== "string") {
		return null;
	}
	return text.trim().slice(0, ASK_MAX_LENGTH).trim() || null;
}

/**
 * Hands a question to the chat, which opens and sends it. False when there is
 * no chat on the page or nothing is asked, so the asker keeps the words.
 */
export function requestAsk(
	text: string,
	target: EventTarget = window
): boolean {
	const question = questionOf(text);
	if (!question) {
		return false;
	}
	// The chat marks the event as taken.
	return !target.dispatchEvent(
		new CustomEvent(ASK_EVENT, { cancelable: true, detail: question })
	);
}

/** Hears the questions; returns how to stop. */
export function onAsk(
	take: (question: string) => void,
	target: EventTarget = window
): () => void {
	const hear = (event: Event) => {
		const question = questionOf((event as CustomEvent<unknown>).detail);
		if (question) {
			event.preventDefault();
			take(question);
		}
	};
	target.addEventListener(ASK_EVENT, hear);
	return () => target.removeEventListener(ASK_EVENT, hear);
}
