export const BUILDER_ACCOUNT_TYPES = ["builder", "employer"] as const;
export const BUILD_PROJECT_TYPES = [
	"app",
	"tool",
	"website",
	"open-source",
] as const;
export const BUILD_COVER_STYLES = ["violet", "orange", "mint", "blue"] as const;
export const COMMUNITY_POST_TYPES = [
	"launch",
	"build-update",
	"discussion",
] as const;
export const BUILD_EVENT_TYPES = ["challenge", "hackathon", "meetup"] as const;

export type BuilderAccountType = (typeof BUILDER_ACCOUNT_TYPES)[number];
export type BuildProjectType = (typeof BUILD_PROJECT_TYPES)[number];
export type BuildCoverStyle = (typeof BUILD_COVER_STYLES)[number];
export type CommunityPostType = (typeof COMMUNITY_POST_TYPES)[number];
export type BuildEventType = (typeof BUILD_EVENT_TYPES)[number];

export interface CommunityAuthor {
	handle: string;
	name: string;
}

export interface PublicBuilderProfile {
	accountType: BuilderAccountType;
	bio: string;
	displayName: string;
	handle: string;
	headline: string;
	isPublic: boolean;
	location: string;
	openToWork: boolean;
	projectCount?: number;
	skills: string[];
	websiteUrl?: string;
}

export interface ShowcaseProject {
	category: string;
	coverStyle: BuildCoverStyle;
	createdAt: string;
	demoUrl?: string;
	description: string;
	id: string;
	owner: CommunityAuthor;
	sourceUrl?: string;
	tagline: string;
	tags: string[];
	title: string;
	type: BuildProjectType;
}

export interface CommunityComment {
	author: CommunityAuthor;
	/** The author of the post liked this reply. */
	authorLiked?: boolean;
	body: string;
	/** The reply was written by the author of the post. */
	byAuthor?: boolean;
	createdAt: string;
	id: string;
	likeCount?: number;
	/** The viewer liked this reply. */
	liked?: boolean;
	/** The first reply of the thread this one answers; none for a reply to the post. */
	parentId?: string;
}

export interface CommunityPost {
	author: CommunityAuthor;
	body: string;
	commentCount: number;
	comments: CommunityComment[];
	createdAt: string;
	id: string;
	likeCount: number;
	liked: boolean;
	projectId?: string;
	tags: string[];
	type: CommunityPostType;
}

export interface BuildEvent {
	description: string;
	endsAt: string;
	id: string;
	joined: boolean;
	location: string;
	mode: "online" | "in-person";
	organizer: CommunityAuthor;
	participantCount: number;
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	tags: string[];
	title: string;
	type: BuildEventType;
}

export interface PageResult<T> {
	items: T[];
	limit: number;
	page: number;
	total: number;
}

export interface BuilderPortfolioResult {
	profile: PublicBuilderProfile | null;
	projects: ShowcaseProject[];
}

export interface PublicPersonResult {
	posts: CommunityPost[];
	profile: PublicBuilderProfile;
	projects: ShowcaseProject[];
}
