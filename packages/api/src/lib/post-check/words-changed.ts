import type { CommunityPostRecord } from "@updatenight/db";

/**
 * When the words of a post last changed: its last edit, else when it was
 * posted. Not `updatedAt`, which every like and every reply sets to now.
 */
export function wordsChangedAt({
	article,
	createdAt,
	edit,
}: Pick<CommunityPostRecord, "article" | "createdAt" | "edit">): Date {
	return edit?.at ?? article?.editedAt ?? createdAt;
}
