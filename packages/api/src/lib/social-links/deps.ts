import type { CommunityPostRecord } from "@updatenight/db";
import {
	type SocialLinksStore,
	socialLinksStore,
} from "@updatenight/db/social-links";
import { LISTED } from "../../routes/community-visibility.ts";
import { type SocialLinksConfig, socialLinksConfig } from "./config.ts";
import { type SocialFetch, socialFetch } from "./http.ts";

/** A post while it is public here. */
export interface PostToCopy {
	/** Its Markdown. */
	body: string;
	/** Until when at most its copies wait for the automatic check. */
	waitsUntil: Date | null;
}

/** What linked accounts need from outside; tests pass their own. */
export interface SocialLinksDeps {
	config: () => SocialLinksConfig | null;
	fetcher: SocialFetch;
	/** Whether the member's plan includes linked accounts. */
	isPro: (userId: string) => Promise<boolean>;
	/** Whether the member's account is still there. */
	memberExists: (userId: string) => Promise<boolean>;
	now: () => Date;
	/** The post while it is public, and only for its author. */
	readPost: (postId: string, userId: string) => Promise<PostToCopy | null>;
	store: () => Promise<SocialLinksStore>;
}

async function readPost(
	postId: string,
	userId: string
): Promise<PostToCopy | null> {
	const { CommunityPost, connectMongo } = await import("@updatenight/db");
	const { LONGEST_WAIT_MS } = await import("../alerts/waiting-alerts.ts");
	await connectMongo();
	const post = await CommunityPost.findOne({
		_id: postId,
		authorId: userId,
		deletedAt: null,
		...LISTED,
	})
		.select("alertsWaitSince body")
		.lean<Pick<CommunityPostRecord, "alertsWaitSince" | "body"> | null>();
	if (!post) {
		return null;
	}
	// The mark goes once the check has read the post, or took too long.
	const since = post.alertsWaitSince;
	return {
		body: post.body,
		waitsUntil: since ? new Date(since.getTime() + LONGEST_WAIT_MS) : null,
	};
}

async function memberExists(userId: string): Promise<boolean> {
	const { connectMongo, User } = await import("@updatenight/db");
	await connectMongo();
	return Boolean(await User.exists({ _id: userId }));
}

export const socialLinksDeps: SocialLinksDeps = {
	config: () => socialLinksConfig(),
	fetcher: socialFetch,
	isPro: async (userId) => {
		const { getTier } = await import("@updatenight/billing");
		return (await getTier(userId)) !== "free";
	},
	memberExists,
	now: () => new Date(),
	readPost,
	store: socialLinksStore,
};
