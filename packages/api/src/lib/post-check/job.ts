import { createHash } from "node:crypto";
import { OpenCodeLimitError } from "@updatenight/ai/ai-backend";
import type { CheckedText, PostVerdict } from "./ask.ts";

/**
 * One run of the automatic check: it reads the public posts that are new or
 * changed since the last run and holds the ones that break the rules. When
 * the model can not answer, the post stays up and is tried again later. A
 * post that is never read shows to the admins (unread.ts).
 */

/** How far back a run looks, so switching it on never reads old posts. */
export const LOOK_BACK_MS = 48 * 60 * 60 * 1000;
/** Most posts one run asks about; the rest wait for the next run. */
export const POSTS_PER_RUN = 20;
/** Failed tries on one text before the check leaves it alone. */
export const MAX_TRIES = 5;
/** How long a post waits for an answer before the admins hear of it. */
export const LONG_WAIT_MS = 60 * 60 * 1000;

export interface PostToCheck extends CheckedText {
	changedAt: Date;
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
	/** Hides the post while it still says what was read and files the report. */
	hold: (
		post: Omit<PostToCheck, "changedAt">,
		verdict: Extract<PostVerdict, { hold: true }>
	) => Promise<boolean>;
	recentPosts: (since: Date) => Promise<PostToCheck[]>;
	save: (check: EarlierCheck) => Promise<void>;
}

export interface PostCheckDeps {
	/** Whether the model answers at all, about words that break no rule. */
	answers: () => Promise<boolean>;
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

/** Names what the model reads, so the same words are never sent twice. */
export function textHash(text: CheckedText): string {
	const read = [text.body, text.tags, text.alts];
	return createHash("sha256")
		.update(
			JSON.stringify([
				...read,
				// Left out where there is none, so what was read stays read.
				...(text.article ? [text.article] : []),
				...(text.earlier?.length ? [text.earlier] : []),
			])
		)
		.digest("hex");
}

function isDue(hash: string, earlier: EarlierCheck | undefined): boolean {
	if (!earlier || earlier.textHash !== hash) {
		return true;
	}
	return earlier.result === "failed" && earlier.tries < MAX_TRIES;
}

const saysSomething = ({ alts, body, tags }: CheckedText) =>
	Boolean(body.trim()) || tags.length > 0 || alts.some(Boolean);
const hasWords = (post: PostToCheck) =>
	saysSomething(post) ||
	Boolean(post.article?.trim()) ||
	Boolean(post.earlier?.some(saysSomething));

interface DuePost {
	hash: string;
	post: PostToCheck;
}

/**
 * Writes down the posts that wait for long already, without a try, so the
 * admins see them also when the look back ends before the model answers.
 */
async function noteLongWaits(
	{ now, store }: PostCheckDeps,
	due: DuePost[],
	checks: Map<string, EarlierCheck>
) {
	const before = now().getTime() - LONG_WAIT_MS;
	for (const { hash, post } of due) {
		if (
			post.changedAt.getTime() < before &&
			checks.get(post.id)?.textHash !== hash
		) {
			await store.save({
				postId: post.id,
				result: "failed",
				textHash: hash,
				tries: 0,
			});
		}
	}
}

export async function checkNewPosts(
	deps: PostCheckDeps
): Promise<PostCheckStats> {
	const { answers, ask, log, now, store } = deps;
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
		.filter(({ hash, post }) => isDue(hash, checks.get(post.id)));
	for (const [at, { hash, post }] of due.slice(0, POSTS_PER_RUN).entries()) {
		const base = { postId: post.id, textHash: hash };
		let verdict: PostVerdict;
		try {
			verdict = await ask(post);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			stats.failed += 1;
			if (error instanceof OpenCodeLimitError || !(await answers())) {
				// The model is down or at its limit, not this post's fault: no try
				// is counted, and the next run picks up what is left.
				log(`stopped, the model does not answer: ${message}`);
				await noteLongWaits(deps, due.slice(at), checks);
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
