import type { CommunityPost } from "@updatenight/types";

/** What kind of post it is, in the words its card shows. */
export const POST_TYPE_LABELS: Record<CommunityPost["type"], string> = {
	launch: "Just launched",
	"build-update": "Build update",
	discussion: "Open discussion",
	reply: "Reply",
};
