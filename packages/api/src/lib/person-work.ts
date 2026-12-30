import type {
	BuilderProfileRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { publicProjects } from "../routes/community-project-verified.ts";
import { publicPost } from "../routes/community-public-shapes.ts";
import { ARTICLE_POSTS, LISTED } from "../routes/community-visibility.ts";
import type { StoredPost } from "./community-reply-groups.ts";
import {
	OPEN_POST,
	THREAD_STARTS,
	underWhatTheyAnswer,
} from "./community-threads.ts";
import { profileOfHandle } from "./earlier-handles.ts";
import { notReported, reportedPostIds } from "./reported-posts.ts";

/**
 * The tabs of a person's page: what each of them holds for this viewer, and
 * the rows after the ones the page came with.
 */

export type WorkList = "articles" | "posts" | "projects" | "replies";

/** How many rows of each tab one read holds. */
export const WORK_PAGE: Record<WorkList, number> = {
	articles: 20,
	posts: 20,
	projects: 24,
	replies: 20,
};

/** Newest first; the id settles two rows of the same moment. */
export const NEWEST_WORK = { createdAt: -1, _id: -1 } as const;

/** The last row the viewer has: when it was made and its id. */
export const WORK_CURSOR = /^(\d{1,15})_([0-9a-f]{24})$/;

/**
 * The person whose page this viewer may open: a public profile, or their own
 * while it is hidden. Null for anybody else.
 */
export async function personSeenBy(
	handle: string,
	viewerId: string | undefined
): Promise<{ own: boolean; profile: BuilderProfileRecord } | null> {
	const profile = await profileOfHandle(handle.toLowerCase(), viewerId);
	const own = Boolean(profile && viewerId && profile.userId === viewerId);
	return profile && (profile.isPublic || own) ? { own, profile } : null;
}

/**
 * Which rows each tab holds, without the posts in `hiddenIds`. The owner of
 * a hidden profile sees all their published work, which hiding the profile
 * hides from everyone else.
 */
export function workOf(userId: string, own: boolean, hiddenIds: string[] = []) {
	const shown = own ? { status: "published" } : LISTED;
	const posts = {
		authorId: userId,
		...shown,
		...THREAD_STARTS,
		...notReported(hiddenIds),
	};
	return {
		articles: { ...posts, ...ARTICLE_POSTS },
		posts,
		projects: { ownerId: userId, ...shown },
		replies: {
			authorId: userId,
			type: "reply",
			...OPEN_POST,
			...notReported(hiddenIds),
			deletedAt: null,
		},
	};
}

/** The rows after the cursor; every row without one. */
function olderThan(cursor: string | undefined): Record<string, unknown> {
	const match = cursor ? WORK_CURSOR.exec(cursor) : null;
	if (!match) {
		return {};
	}
	const createdAt = new Date(Number(match[1]));
	return {
		$or: [
			{ createdAt: { $lt: createdAt } },
			{ _id: { $lt: match[2] }, createdAt },
		],
	};
}

export interface WorkQuery {
	after?: string;
	list: WorkList;
	own: boolean;
	userId: string;
	viewerId?: string;
}

/**
 * The next rows of one tab. A cursor and not a page number, so nothing shows
 * twice or is skipped when rows came or went since the page was read.
 */
export async function olderWork({
	after,
	list,
	own,
	userId,
	viewerId,
}: WorkQuery) {
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	const hiddenIds = await reportedPostIds(viewerId);
	const filter: Record<string, unknown> = {
		...workOf(userId, own, hiddenIds)[list],
		...olderThan(after),
	};
	const size = WORK_PAGE[list];
	// One row more than asked for says whether there are more.
	if (list === "projects") {
		const found = await ShowcaseProject.find(filter)
			.sort(NEWEST_WORK)
			.limit(size + 1)
			.lean<ShowcaseProjectRecord[]>();
		return {
			items: await publicProjects(found.slice(0, size)),
			more: found.length > size,
		};
	}
	const found = await CommunityPost.find(filter)
		.sort(NEWEST_WORK)
		.limit(size + 1)
		.lean<StoredPost[]>();
	const rows = found.slice(0, size);
	return {
		items:
			list === "replies"
				? await underWhatTheyAnswer(rows, viewerId, hiddenIds)
				: rows.map((post) => publicPost(post, viewerId)),
		more: found.length > size,
	};
}
