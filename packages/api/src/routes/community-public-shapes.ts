import type {
	BuildEventRecord,
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import type { ReportReason } from "@updatenight/db/report-kinds";
import type { PostAttachment, PostReaction } from "@updatenight/types";
import { shownReactions } from "../lib/reaction-summary.ts";

// The public JSON shapes of community records. Fields not listed here (the
// owner ids, the full like and participant lists) never leave the API.

export function publicProfile(profile: BuilderProfileRecord) {
	return {
		id: profile._id.toString(),
		accountType: profile.accountType,
		bio: profile.bio,
		displayName: profile.displayName,
		handle: profile.handle,
		headline: profile.headline,
		isPublic: profile.isPublic,
		location: profile.location,
		openToWork: profile.openToWork,
		skills: profile.skills,
		websiteUrl: profile.websiteUrl,
	};
}

export function publicProject(project: ShowcaseProjectRecord) {
	return {
		id: project._id.toString(),
		category: project.category,
		coverStyle: project.coverStyle,
		createdAt: project.createdAt,
		demoUrl: project.demoUrl,
		description: project.description,
		owner: { handle: project.ownerHandle, name: project.ownerName },
		sourceUrl: project.sourceUrl,
		tags: project.tags,
		tagline: project.tagline,
		title: project.title,
		type: project.type,
	};
}

export function publicEvent(event: BuildEventRecord, viewerId?: string) {
	return {
		id: event._id.toString(),
		description: event.description,
		endsAt: event.endsAt,
		location: event.location,
		mode: event.mode,
		organizer: {
			handle: event.organizerHandle,
			name: event.organizerName,
		},
		participantCount: event.participantIds.length,
		joined: viewerId ? event.participantIds.includes(viewerId) : false,
		prize: event.prize,
		registrationUrl: event.registrationUrl,
		startsAt: event.startsAt,
		tags: event.tags,
		title: event.title,
		type: event.type,
	};
}

/** The fields of a stored post that its public shape reads. */
export type PostShapeFields = Pick<
	CommunityPostRecord,
	| "_id"
	| "authorHandle"
	| "authorName"
	| "body"
	| "createdAt"
	| "likedBy"
	| "projectId"
	| "tags"
	| "type"
> &
	Partial<
		Pick<
			CommunityPostRecord,
			| "allowReactions"
			| "article"
			| "attachments"
			| "deletedAt"
			| "edit"
			| "reactions"
			| "replyCount"
			| "replyToId"
			| "rootId"
			| "target"
			| "viewCount"
		>
	> & {
		/** Never stored: lib/held-posts.ts sets it for the author of the post. */
		held?: HeldMark;
	};

/** The automatic check hid the post until an admin has read it. */
export interface HeldMark {
	reason: ReportReason;
}

/** The card of an article: its text is only on its own page. */
export interface PublicArticleCard {
	cover: string | null;
	editedAt?: Date;
	excerpt: string;
	readingMinutes: number;
	title: string;
}

function publicArticle(
	article: NonNullable<CommunityPostRecord["article"]>
): PublicArticleCard {
	return {
		cover: article.cover ?? null,
		...(article.editedAt ? { editedAt: article.editedAt } : {}),
		excerpt: article.excerpt,
		readingMinutes: article.readingMinutes,
		title: article.title,
	};
}

/**
 * A post (or a reply) as the public sees it. Who liked it stays private; the
 * post only says how many did and whether the viewer is among them. A post
 * its author deleted while replies hang from it keeps only its place.
 */
export interface PublicPost {
	/** Set when the post is an article: what the feed shows of it. */
	article?: PublicArticleCard;
	// Its photos; left out while there are none.
	attachments?: PostAttachment[];
	author: { handle: string; name: string };
	body: string;
	createdAt: Date;
	/** Set once the post changed after its first minutes. */
	edited?: { at: Date; byModerator?: true };
	gone?: "deleted" | "unavailable";
	/** Only on the author's own post, while it waits for an admin. */
	held?: HeldMark;
	id: string;
	likeCount: number;
	liked: boolean;
	projectId?: string;
	/** Left out while the author has reactions off. */
	reactions?: PostReaction[];
	replyCount: number;
	replyToId: string | null;
	rootId: string | null;
	tags: string[];
	target: { itemId: string; itemType: "entry" | "news" } | null;
	type: PostShapeFields["type"];
	// Opens of the post's page in all time; left out while there are none.
	viewCount?: number;
}

export function publicAttachment(photo: PostAttachment): PostAttachment {
	const { alt, height, id, url, width } = photo;
	return { alt, height, id, url, width };
}

/** Quick fixes move `original` along, so they never show as an edit. */
function editedMark(
	edit: CommunityPostRecord["edit"]
): Pick<PublicPost, "edited"> {
	if (!edit || edit.version <= edit.original) {
		return {};
	}
	return {
		edited: {
			at: edit.at,
			...(edit.byStaff && { byModerator: true as const }),
		},
	};
}

/**
 * `openRoots` are the threads whose author has reactions on
 * (`rootsWithReactions`). Without it a reply shows none.
 */
export function publicPost(
	post: PostShapeFields,
	viewerId?: string,
	openRoots?: ReadonlySet<string>
): PublicPost {
	const base = {
		id: post._id.toString(),
		createdAt: post.createdAt,
		replyCount: post.replyCount ?? 0,
		replyToId: post.replyToId ?? null,
		rootId: post.rootId ?? null,
		target: post.target
			? { itemId: post.target.itemId, itemType: post.target.itemType }
			: null,
	};
	if (post.deletedAt) {
		return {
			...base,
			author: { handle: "", name: "" },
			body: "",
			gone: "deleted",
			liked: false,
			likeCount: 0,
			tags: [],
			type: post.type,
		};
	}
	return {
		...base,
		...(post.article ? { article: publicArticle(post.article) } : {}),
		author: { handle: post.authorHandle, name: post.authorName },
		body: post.body,
		...editedMark(post.edit),
		...(post.held ? { held: post.held } : {}),
		liked: viewerId ? post.likedBy.includes(viewerId) : false,
		likeCount: post.likedBy.length,
		projectId: post.projectId ?? undefined,
		...shownReactions(post, viewerId, openRoots),
		tags: post.tags,
		type: post.type,
		...(post.viewCount ? { viewCount: post.viewCount } : {}),
		...(post.attachments?.length
			? { attachments: post.attachments.map(publicAttachment) }
			: {}),
	};
}

/** The place of a post that is hidden or gone, in the chain above a reply. */
export function unavailablePost(id: string): PublicPost {
	return {
		id,
		author: { handle: "", name: "" },
		body: "",
		createdAt: new Date(0),
		gone: "unavailable",
		liked: false,
		likeCount: 0,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		tags: [],
		target: null,
		type: "reply",
	};
}
