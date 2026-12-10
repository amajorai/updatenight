import type {
	BuildEventRecord,
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";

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

type StoredComment = CommunityPostRecord["comments"][number];

/**
 * A reply as the public sees it. Who liked it stays private; the reply only
 * says whether the viewer and the post's author are among them.
 */
export function publicComment(
	comment: StoredComment,
	postAuthorId: string,
	viewerId?: string
) {
	const likedBy = comment.likedBy ?? [];
	return {
		id: comment._id.toString(),
		author: { handle: comment.authorHandle, name: comment.authorName },
		authorLiked: likedBy.includes(postAuthorId),
		body: comment.body,
		byAuthor: comment.authorId === postAuthorId,
		createdAt: comment.createdAt,
		liked: viewerId ? likedBy.includes(viewerId) : false,
		likeCount: likedBy.length,
		parentId: comment.parentId ?? undefined,
	};
}

export function publicPost(post: CommunityPostRecord, viewerId?: string) {
	return {
		id: post._id.toString(),
		author: { handle: post.authorHandle, name: post.authorName },
		body: post.body,
		comments: post.comments
			.slice(-5)
			.map((comment) => publicComment(comment, post.authorId, viewerId)),
		commentCount: post.comments.length,
		createdAt: post.createdAt,
		liked: viewerId ? post.likedBy.includes(viewerId) : false,
		likeCount: post.likedBy.length,
		projectId: post.projectId,
		tags: post.tags,
		type: post.type,
	};
}
