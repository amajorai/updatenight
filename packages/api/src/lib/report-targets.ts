import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { PUBLIC_REPORT_TARGETS } from "@updatenight/db/report-kinds";
import { isPrivateTo } from "./community-reply-groups.ts";
import { isListedTodo } from "./todo-reports.ts";

type PublicReportTarget = (typeof PUBLIC_REPORT_TARGETS)[number];

/** A post or a reply that shows its words to the person now. */
async function isOpenTo(postId: string, viewerId: string): Promise<boolean> {
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findById(postId)
		.select("authorId deletedAt ownerPublic status type")
		.lean<Pick<
			CommunityPostRecord,
			"authorId" | "deletedAt" | "ownerPublic" | "status" | "type"
		> | null>();
	return (
		post?.status === "published" &&
		!post.deletedAt &&
		!isPrivateTo(post, viewerId)
	);
}

/**
 * Whether the person can open what they report. A target that is missing,
 * hidden, deleted or private to somebody else is the same "no".
 */
export async function isReportable(
	targetType: PublicReportTarget,
	targetId: string,
	viewerId: string
): Promise<boolean> {
	if (!isObjectId(targetId)) {
		return false;
	}
	if (targetType === "todo") {
		return await isListedTodo(targetId);
	}
	if (targetType === "post" || targetType === "reply") {
		return await isOpenTo(targetId, viewerId);
	}
	const { Entry, News } = await import("@updatenight/db");
	const published = { _id: targetId, status: "published" };
	return Boolean(
		targetType === "news"
			? await News.exists(published)
			: await Entry.exists(published)
	);
}
