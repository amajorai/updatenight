import type {
	BuildEventRecord,
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import {
	admitCommunityWrite,
	type CommunityWriteKind,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";

export const objectIdPattern = /^[a-f\d]{24}$/i;

// True when the user's hourly budget or the global daily budget for this kind
// of community write is used up. The create handlers answer 429 then.
export async function overWriteBudget(
	kind: CommunityWriteKind,
	userId: string
): Promise<boolean> {
	try {
		await admitCommunityWrite(kind, userId);
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

export const TOO_MANY_WRITES = { error: "Too many requests" } as const;

export function escapeRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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

export function publicPost(post: CommunityPostRecord, viewerId?: string) {
	return {
		id: post._id.toString(),
		author: { handle: post.authorHandle, name: post.authorName },
		body: post.body,
		comments: post.comments.slice(-5).map((comment) => ({
			id: comment._id.toString(),
			author: { handle: comment.authorHandle, name: comment.authorName },
			body: comment.body,
			createdAt: comment.createdAt,
		})),
		commentCount: post.comments.length,
		createdAt: post.createdAt,
		liked: viewerId ? post.likedBy.includes(viewerId) : false,
		likeCount: post.likedBy.length,
		projectId: post.projectId,
		tags: post.tags,
		type: post.type,
	};
}
