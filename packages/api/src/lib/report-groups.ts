import { isObjectId } from "@updatenight/db/object-id";
import type {
	ReportReason,
	ReportStatus,
	ReportTarget,
} from "@updatenight/db/report-kinds";

/** Most notes shown per reported target, newest first. */
export const NOTES_PER_GROUP = 5;
/** Characters of a post or reply body shown in a preview. */
export const PREVIEW_CHARS = 280;

/** A stored report as the review reads it. */
export interface StoredReport {
	createdAt: Date | string;
	note?: string | null;
	postId?: string | null;
	reason: ReportReason;
	status: ReportStatus;
	targetId: string;
	targetType: ReportTarget;
}

export type ReportPreview =
	| {
			authorHandle: string;
			authorName: string;
			body: string;
			status: string;
	  }
	| {
			authorHandle: string;
			authorName: string;
			body: string;
			postAuthorHandle: string;
	  }
	| { sourceUrl: string; title: string }
	| { componentSlug?: string; kind: string; name: string; slug: string };

export interface ReportGroup {
	count: number;
	firstReportedAt: string;
	lastReportedAt: string;
	notes: { at: string; note: string; reason: ReportReason }[];
	postId: string | null;
	preview: ReportPreview | null;
	reasons: Partial<Record<ReportReason, number>>;
	status: ReportStatus;
	targetId: string;
	targetType: ReportTarget;
}

export function groupKey(targetType: string, targetId: string): string {
	return `${targetType}:${targetId}`;
}

const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * The reports grouped by target, the most recently reported target first.
 * `rows` come newest first, so the first row of a group is its latest.
 */
export function groupReports(
	rows: StoredReport[],
	status: ReportStatus
): ReportGroup[] {
	const groups = new Map<string, ReportGroup>();
	for (const row of rows) {
		const key = groupKey(row.targetType, row.targetId);
		const at = iso(row.createdAt);
		let group = groups.get(key);
		if (!group) {
			group = {
				count: 0,
				firstReportedAt: at,
				lastReportedAt: at,
				notes: [],
				postId: row.postId ?? null,
				preview: null,
				reasons: {},
				status,
				targetId: row.targetId,
				targetType: row.targetType,
			};
			groups.set(key, group);
		}
		group.count += 1;
		group.reasons[row.reason] = (group.reasons[row.reason] ?? 0) + 1;
		group.postId ??= row.postId ?? null;
		if (at < group.firstReportedAt) {
			group.firstReportedAt = at;
		}
		if (at > group.lastReportedAt) {
			group.lastReportedAt = at;
		}
		if (row.note && group.notes.length < NOTES_PER_GROUP) {
			group.notes.push({ at, note: row.note, reason: row.reason });
		}
	}
	return [...groups.values()].sort((a, b) =>
		b.lastReportedAt.localeCompare(a.lastReportedAt)
	);
}

interface StoredComment {
	_id: { toString(): string };
	authorHandle: string;
	authorName: string;
	body: string;
}

interface StoredPost {
	_id: { toString(): string };
	authorHandle: string;
	authorName: string;
	body: string;
	comments?: StoredComment[];
	status: string;
}

interface StoredStory {
	_id: unknown;
	sourceUrl: string;
	title: string;
}

interface StoredEntry {
	_id: unknown;
	componentSlug?: string;
	kind: string;
	name: string;
	slug: string;
}

const clip = (text: string) => text.slice(0, PREVIEW_CHARS);

function idsOf(groups: ReportGroup[], types: ReportTarget[]): string[] {
	const ids = new Set<string>();
	for (const group of groups) {
		if (!types.includes(group.targetType)) {
			continue;
		}
		const id = group.targetType === "reply" ? group.postId : group.targetId;
		if (id && isObjectId(id)) {
			ids.add(id);
		}
	}
	return [...ids];
}

function previewOf(
	group: ReportGroup,
	posts: Map<string, StoredPost>,
	others: Map<string, ReportPreview>
): ReportPreview | null {
	if (group.targetType === "post") {
		const post = posts.get(group.targetId);
		return post
			? {
					authorHandle: post.authorHandle,
					authorName: post.authorName,
					body: clip(post.body),
					status: post.status,
				}
			: null;
	}
	if (group.targetType === "reply") {
		const post = group.postId ? posts.get(group.postId) : undefined;
		const reply = post?.comments?.find(
			(comment) => comment._id.toString() === group.targetId
		);
		return post && reply
			? {
					authorHandle: reply.authorHandle,
					authorName: reply.authorName,
					body: clip(reply.body),
					postAuthorHandle: post.authorHandle,
				}
			: null;
	}
	return others.get(groupKey(group.targetType, group.targetId)) ?? null;
}

/** Sets the preview of every group whose target still exists. */
export async function withPreviews(
	groups: ReportGroup[]
): Promise<ReportGroup[]> {
	const postIds = idsOf(groups, ["post", "reply"]);
	const newsIds = idsOf(groups, ["news"]);
	const entryIds = idsOf(groups, ["entry"]);
	if (postIds.length + newsIds.length + entryIds.length === 0) {
		return groups;
	}
	const { CommunityPost, Entry, News } = await import("@updatenight/db");
	const [posts, stories, entries] = await Promise.all([
		postIds.length > 0
			? CommunityPost.find({ _id: { $in: postIds } })
					.select("authorName authorHandle body status comments")
					.lean<StoredPost[]>()
			: [],
		newsIds.length > 0
			? News.find({ _id: { $in: newsIds } })
					.select("title sourceUrl")
					.lean<StoredStory[]>()
			: [],
		entryIds.length > 0
			? Entry.find({ _id: { $in: entryIds } })
					.select("name kind slug componentSlug")
					.lean<StoredEntry[]>()
			: [],
	]);
	const postMap = new Map(posts.map((post) => [post._id.toString(), post]));
	const others = new Map<string, ReportPreview>();
	for (const story of stories) {
		others.set(groupKey("news", String(story._id)), {
			sourceUrl: story.sourceUrl,
			title: story.title,
		});
	}
	for (const entry of entries) {
		others.set(groupKey("entry", String(entry._id)), {
			kind: entry.kind,
			name: entry.name,
			slug: entry.slug,
			...(entry.componentSlug ? { componentSlug: entry.componentSlug } : {}),
		});
	}
	return groups.map((group) => ({
		...group,
		preview: previewOf(group, postMap, others),
	}));
}
