import type { PageContext } from "@updatenight/api/agent";
import {
	type NamedLink,
	namedLinks,
	namesIn,
} from "@updatenight/types/agent-links";
import type { CatalogContextEntry } from "./ai-catalog.ts";

/**
 * The names in an answer that the model knew without a lookup step: from the
 * first guess at the question and from the page the member is on. The chat
 * page sees neither, so the answer carries them along to be linked.
 */
export function answerNameLinks(
	steps: readonly { text: string }[],
	entries: CatalogContextEntry[],
	page: PageContext | null
): NamedLink[] {
	return namesIn(
		steps.map(({ text }) => text).join("\n"),
		namedLinks(
			entries,
			page?.content ? { ...page.content, path: page.path } : null
		)
	);
}
