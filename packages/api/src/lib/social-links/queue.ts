import { type SocialLinksDeps, socialLinksDeps } from "./deps.ts";
import { kickCrossPosts } from "./server.ts";

/** What the answer to a new post says about its copies. */
export interface QueuedCopies {
	/** The copies could not be queued; the post itself is up. */
	crossPostFailed?: true;
	/** How many copies are on their way. */
	crossPosts?: number;
}

async function queue(
	userId: string,
	postId: string,
	accountIds: readonly string[],
	deps: SocialLinksDeps
): Promise<QueuedCopies> {
	const store = await deps.store();
	// The choice is the member's next default, no account included.
	await store.setSelected(userId, accountIds);
	if (accountIds.length === 0) {
		return {};
	}
	if (!(await deps.isPro(userId))) {
		return { crossPostFailed: true };
	}
	const wanted = new Set(accountIds);
	const accounts = (await store.listAccounts(userId)).filter((account) =>
		wanted.has(account.id)
	);
	const now = deps.now();
	const saved = await Promise.all(
		accounts.map(({ accountKey, handle, platform }) =>
			store.addJob({ accountKey, handle, platform, postId, userId }, now)
		)
	);
	const crossPosts = saved.filter(Boolean).length;
	return {
		...(crossPosts > 0 && { crossPosts }),
		...(accounts.length < wanted.size && { crossPostFailed: true as const }),
	};
}

/**
 * Saves one job per picked account for a post that was just made, and starts
 * the sending. Only the member's own linked accounts count. Never throws: the
 * post is up, and a failure here must not look like a failed post.
 */
export async function queueCrossPosts(
	userId: string,
	postId: string,
	accountIds: readonly string[],
	deps: SocialLinksDeps = socialLinksDeps,
	kick: (deps: SocialLinksDeps) => void = kickCrossPosts
): Promise<QueuedCopies> {
	if (!deps.config()) {
		return {};
	}
	try {
		const queued = await queue(userId, postId, accountIds, deps);
		if (queued.crossPosts) {
			kick(deps);
		}
		return queued;
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[social-links] queue failed: ${name}`);
		return { crossPostFailed: true };
	}
}
