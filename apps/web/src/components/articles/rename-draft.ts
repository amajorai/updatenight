import type { ArticleForEditing } from "@updatenight/types";
import { apiGet, apiPut } from "@/src/lib/api";
import {
	articleDraftApi,
	newArticleId,
	versionOf,
	withOrigin,
} from "@/src/lib/articles";

/**
 * Gives a draft another title and leaves the rest as the server has it now.
 * It names the text it read, so words another tab saves in between are never
 * written over: then it throws. Answers when it was saved.
 */
export async function renameDraft(id: string, title: string): Promise<string> {
	const path = articleDraftApi(id);
	const { article } = await apiGet<{ article: ArticleForEditing }>(path);
	const { allowReactions = true, cover, markdown } = article;
	const { savedAt } = await apiPut<{ savedAt: string }>(
		withOrigin(path, { base: versionOf(article), editor: newArticleId() }),
		{ allowReactions, cover, markdown, title }
	);
	return savedAt;
}
