/**
 * Emoji reactions on posts, articles and their replies, next to the like. A
 * heart is never a reaction: it is the like, with its own count.
 */

/** The emoji of the like, which the picker turns into the like. */
export const LIKE_EMOJI = "❤️";
/** The reactions the tray offers beside the heart, before the full picker. */
export const QUICK_REACTIONS = ["👍", "🔥", "😂", "😮", "👏"] as const;
/** How many different reactions one person can have on one post. */
export const MAX_REACTIONS_EACH = 5;
/** How many different reactions one post can have. */
export const MAX_REACTIONS_ON_POST = 20;

/** One reaction under a post and how many chose it, the same for everybody. */
export interface ReactionCount {
	count: number;
	emoji: string;
}

/** One reaction as a viewer sees it: with whether they chose it too. */
export interface PostReaction extends ReactionCount {
	mine: boolean;
}

/** What POST /community/feed/:postId/reactions answers. */
export interface PostReactionsAnswer {
	reactions: PostReaction[];
}

/** What PUT /community/posts/:postId/allow-reactions answers. */
export interface AllowReactionsAnswer {
	allow: boolean;
	/** What is shown again, when the author turned them on. */
	reactions?: PostReaction[];
}

/** Somebody who reacted. Only people with a public page are named. */
export interface ReactionPerson {
	handle: string;
	image: string | null;
	name: string;
}

/** Who chose one reaction. */
export interface ReactionPeople {
	count: number;
	emoji: string;
	/** How many of `count` are not in `people`. */
	others: number;
	people: ReactionPerson[];
}

/** What GET /community/posts/:postId/reactions answers. */
export interface ReactionPeopleAnswer {
	reactions: ReactionPeople[];
}
