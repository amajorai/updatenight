/**
 * Small rules on one reader's picks that the send's picks part and the
 * message both use. Pure, with no database, so the test send and the
 * message can use them without loading the picks part.
 */
import type { IssueContent } from "@updatenight/types/newsletter";
import type { ReaderPicks } from "./template-props.ts";

/** True when the picks fill a block; empty picks leave it out. */
export function hasPicks(picks: ReaderPicks | undefined): picks is ReaderPicks {
	return Boolean(picks && picks.stories.length + picks.tools.length > 0);
}

/**
 * Only picks the issue itself holds. pickForReader chooses from the issue's
 * picks already; this keeps it that way whatever changes there, so the
 * block never shows an item of another issue, a paid daily one included.
 */
export function withinIssue(
	picks: ReaderPicks,
	content: Pick<IssueContent, "news" | "tools">
): ReaderPicks {
	const entryIds = new Set(content.tools.map((tool) => tool.entryId));
	const newsIds = new Set(content.news.map((story) => story.newsId));
	return {
		...picks,
		stories: picks.stories.filter((story) => newsIds.has(story.newsId)),
		tools: picks.tools.filter((tool) => entryIds.has(tool.entryId)),
	};
}
