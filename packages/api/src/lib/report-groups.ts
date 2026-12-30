import { isObjectId } from "@updatenight/db/object-id";
import {
	AUTO_CHECK_REPORTER,
	type ReportReason,
	type ReportStatus,
	type ReportTarget,
} from "@updatenight/db/report-kinds";
import { todoPreviews } from "./todo-reports.ts";

/** Most notes shown per reported target, newest first. */
export const NOTES_PER_GROUP = 5;
/** Characters of a post or reply body shown in a preview. */
export const PREVIEW_CHARS = 280;

/** A stored report as the review reads it. */
export interface StoredReport {
	createdAt: Date | string;
	/** The copy a report of a direct message carries. */
	message?: {
		authorHandle: string;
		authorName: string;
		body: string;
		context?: { body: string; byAuthor: boolean }[];
	} | null;
	note?: string | null;
	postId?: string | null;
	reason: ReportReason;
	reporterId?: string;
	status: ReportStatus;
	targetId: string;
	targetType: ReportTarget;
	updatedAt?: Date | string;
}

/**
 * What a review shows of a reported target. Posts and replies share a shape:
 * a reply is a post, and a reply reported before replies became posts keeps
 * its id, so its report finds it as a post.
 */
export type ReportPreview =
	| {
			authorHandle: string;
			authorName: string;
			body: string;
			/** The messages before a reported direct message, oldest first. */
			context?: { body: string; byAuthor: boolean }[];
			deleted?: boolean;
			/** The post is a reply, whatever kind of target the report names. */
			reply?: boolean;
			status: string;
	  }
	| { sourceUrl: string; title: string }
	| { componentSlug?: string; kind: string; name: string; slug: string };

export interface ReportGroup {
	count: number;
	firstReportedAt: string;
	/** The automatic check filed one of these reports and hid the post. */
	held?: true;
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

/**
 * What the review shows of a reported direct message: the copy in the report,
 * in full. The conversation itself is never read.
 */
function messagePreview(row: StoredReport): ReportPreview | null {
	if (!(row.targetType === "message" && row.message)) {
		return null;
	}
	const { authorHandle, authorName, body, context = [] } = row.message;
	return {
		authorHandle,
		authorName,
		body,
		context: context.map((item) => ({
			body: item.body,
			byAuthor: item.byAuthor,
		})),
		status: "sent",
	};
}

const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * When the target was last reported. Reporting it again changes the report
 * that is there: the check does so for a post it holds again after an edit.
 * A closed report also changes when it is closed, so there the start counts.
 */
const reportedAt = (row: StoredReport) =>
	iso((row.status === "open" && row.updatedAt) || row.createdAt);

/** The reports grouped by target, the most recently reported target first. */
export function groupReports(
	rows: StoredReport[],
	status: ReportStatus
): ReportGroup[] {
	const groups = new Map<string, ReportGroup>();
	const newestFirst = rows
		.map((row) => ({ at: reportedAt(row), row }))
		.sort((a, b) => b.at.localeCompare(a.at));
	for (const { at, row } of newestFirst) {
		const key = groupKey(row.targetType, row.targetId);
		const firstAt = iso(row.createdAt);
		let group = groups.get(key);
		if (!group) {
			group = {
				count: 0,
				firstReportedAt: firstAt,
				lastReportedAt: at,
				notes: [],
				postId: row.postId ?? null,
				preview: messagePreview(row),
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
		if (row.reporterId === AUTO_CHECK_REPORTER) {
			group.held = true;
		}
		if (firstAt < group.firstReportedAt) {
			group.firstReportedAt = firstAt;
		}
		if (row.note && group.notes.length < NOTES_PER_GROUP) {
			group.notes.push({ at, note: row.note, reason: row.reason });
		}
	}
	return [...groups.values()].sort((a, b) =>
		b.lastReportedAt.localeCompare(a.lastReportedAt)
	);
}

interface StoredPost {
	_id: { toString(): string };
	authorHandle: string;
	authorName: string;
	body: string;
	deletedAt?: Date | null;
	status: string;
	type?: string;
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
		if (isObjectId(group.targetId)) {
			ids.add(group.targetId);
		}
	}
	return [...ids];
}

function previewOf(
	group: ReportGroup,
	posts: Map<string, StoredPost>,
	others: Map<string, ReportPreview>
): ReportPreview | null {
	if (group.targetType === "post" || group.targetType === "reply") {
		const post = posts.get(group.targetId);
		return post
			? {
					authorHandle: post.authorHandle,
					authorName: post.authorName,
					body: clip(post.body),
					...(post.deletedAt ? { deleted: true } : {}),
					...(post.type === "reply" ? { reply: true } : {}),
					status: post.status,
				}
			: null;
	}
	return (
		others.get(groupKey(group.targetType, group.targetId)) ?? group.preview
	);
}

/** Sets the preview of every group whose target still exists. */
export async function withPreviews(
	groups: ReportGroup[]
): Promise<ReportGroup[]> {
	const postIds = idsOf(groups, ["post", "reply"]);
	const newsIds = idsOf(groups, ["news"]);
	const entryIds = idsOf(groups, ["entry"]);
	const todoIds = idsOf(groups, ["todo"]);
	if (
		postIds.length + newsIds.length + entryIds.length + todoIds.length ===
		0
	) {
		return groups;
	}
	const { CommunityPost, Entry, News } = await import("@updatenight/db");
	const [posts, stories, entries, todos] = await Promise.all([
		postIds.length > 0
			? CommunityPost.find({ _id: { $in: postIds } })
					.select("authorName authorHandle body deletedAt status type")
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
		todoIds.length > 0 ? todoPreviews(todoIds) : [],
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
	for (const { id, preview } of todos) {
		others.set(groupKey("todo", id), preview);
	}
	return groups.map((group) => ({
		...group,
		preview: previewOf(group, postMap, others),
	}));
}
