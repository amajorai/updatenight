import { useMemo, useState } from "react";
import {
	isActionResultMessage,
	type MessageLike,
	withPendingActionParts,
} from "./agent-actions";
import { nameLinker } from "./name-links";

/**
 * What the member sees of the chat: the messages sent back for the model
 * stay out, pending actions become cards, and names in answers link to their
 * pages.
 */
export function useShownMessages<M extends MessageLike>(messages: M[]): M[] {
	const [linkNames] = useState(nameLinker);
	return useMemo(
		() =>
			withPendingActionParts(
				linkNames(messages.filter((message) => !isActionResultMessage(message)))
			),
		[linkNames, messages]
	);
}
