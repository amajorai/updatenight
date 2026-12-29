import { createHash } from "node:crypto";
import { OpenCodeLimitError } from "@updatenight/ai/ai-backend";
import type { CheckedText, PostVerdict } from "./ask.ts";

/**
 * One run of the automatic check: it reads the public posts that are new or
 * changed since the last run and holds the ones that break the rules. When
 * the model can not answer, the post stays up and is tried again later.
 */

/** How far back a run looks, so switching it on never reads old posts. */
export const LOOK_BACK_MS = 48 * 60 * 60 * 1000;
/** Most posts one run asks about; the rest wait for the next run. */
export const POSTS_PER_RUN = 20;
/** Failed tries on one text before the check leaves it alone. */
export const MAX_TRIES = 5;

export interface PostToCheck extends CheckedText {
	id: string;
}

export interface EarlierCheck {
	postId: string;
	result: "failed" | "held" | "ok";
	textHash: string;
	tries: number;
}

export interface PostCheckStore {
	checksOf: (ids: string[]) => Promise<EarlierCheck[]>;
	/** Hides the post while it still says `post.body` and files the report. */
	hold: (
		post: PostToCheck,
		verdict: Extract<PostVerdict, { hold: true }>
	) => Promise<boolean>;
	recentPosts: (since: Date) => Promise<PostToCheck[]>;
	save: (check: EarlierCheck) => Promise<void>;
}

export interface PostCheckDeps {
	ask: (text: CheckedText) => Promise<PostVerdict>;
	log: (line: string) => void;
	now: () => Date;
	store: PostCheckStore;
}

export interface PostCheckStats {
	checked: number;
	failed: number;
	held: number;
}

export function textHash(text: CheckedText): string {
	return createHash("sha256")
		.update(JSON.stringify([text.body, text.tags, text.alts]))
		.digest("hex");
}

function isDue(hash: string, earlier: EarlierCheck | undefined): boolean {
	if (!earlier || earlier.textHash !== hash) {
		return true;
	}
	return earlier.result === "failed" && earlier.tries < MAX_TRIES;
}

const hasWords = (post: PostToCheck) =>
	Boolean(post.body.trim()) || post.tags.length > 0 || post.alts.some(Boolean);

export async function checkNewPosts(
	deps: PostCheckDeps
): Promise<PostCheckStats> {
	const { ask, log, now, store } = deps;
	const stats: PostCheckStats = { checked: 0, failed: 0, held: 0 };
	const posts = (
		await store.recentPosts(new Date(now().getTime() - LOOK_BACK_MS))
	).filter(hasWords);
	if (posts.length === 0) {
		return stats;
	}
	const checks = new Map(
		(await store.checksOf(posts.map((post) => post.id))).map((check) => [
			check.postId,
			check,
		])
	);
	const due = posts
		.map((post) => ({ hash: textHash(post), post }))
		.filter(({ hash, post }) => isDue(hash, checks.get(post.id)))
		.slice(0, POSTS_PER_RUN);
	for (const { hash, post } of due) {
		const base = { postId: post.id, textHash: hash };
		let verdict: PostVerdict;
		try {
			verdict = await ask(post);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			stats.failed += 1;
			if (error instanceof OpenCodeLimitError) {
				// The plan is at its limit, not this post's fault: no try is counted.
				log(`stopped: ${message}`);
				return stats;
			}
			const earlier = checks.get(post.id);
			const tries = earlier?.textHash === hash ? earlier.tries + 1 : 1;
			await store.save({ ...base, result: "failed", tries });
			log(`post ${post.id} not checked, try ${tries}: ${message}`);
			continue;
		}
		if (!verdict.hold) {
			await store.save({ ...base, result: "ok", tries: 0 });
			stats.checked += 1;
			continue;
		}
		// Changed or gone while the model read it: the next run reads the new text.
		if (await store.hold(post, verdict)) {
			await store.save({ ...base, result: "held", tries: 0 });
			stats.checked += 1;
			stats.held += 1;
		}
	}
	return stats;
}
