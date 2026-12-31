import { serverStop } from "@updatenight/config/server-stop";
import type {
	CrossPostJobRecord,
	CrossPostResult,
	LinkedAccountRecord,
	SocialLinksStore,
} from "@updatenight/db/social-links";
import { SecretBoxError } from "../secret-box.ts";
import { type BlueskySecret, sendToBluesky } from "./bluesky.ts";
import { openLink, type SocialLinksConfig } from "./config.ts";
import type { SocialLinksDeps } from "./deps.ts";
import { type MastodonSecret, sendToMastodon } from "./mastodon.ts";
import type { CopyToSend, SendResult } from "./network.ts";
import { plainPostText } from "./text.ts";

/**
 * Sends the queued copies. A job is taken with one atomic update and a lease
 * that is longer than every request together. An attempt that dies before the
 * post request is queued again; one that dies after it is "unknown", and
 * only the member can send that again.
 */

const MINUTE_MS = 60 * 1000;
/** Far longer than an attempt: at most four requests of 15 seconds. */
export const LEASE_MS = 5 * MINUTE_MS;
/** The waits after a clear failure; after the last one it is failed. */
export const RETRY_WAITS_MS = [1, 5, 30, 120, 720].map(
	(minutes) => minutes * MINUTE_MS
);
/** How soon a copy that waits for the automatic check is looked at again. */
export const CHECK_WAIT_MS = 10 * 1000;
const LANES = 4;

export const UNKNOWN_REASON =
	"No answer came back, so it may be there already. Check before you send it again.";
export const WAITING_REASON = "Goes out once the post has been checked.";
const OUR_PROBLEM = "Something went wrong on our side.";

function send(
	account: LinkedAccountRecord,
	copy: CopyToSend,
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<SendResult> {
	if (account.platform === "bluesky") {
		return sendToBluesky(
			deps.fetcher,
			{
				accountKey: account.accountKey,
				secret: openLink<BlueskySecret>(account.sealedSecret, config),
			},
			copy
		);
	}
	return sendToMastodon(
		deps.fetcher,
		{
			origin: account.origin,
			secret: openLink<MastodonSecret>(account.sealedSecret, config),
		},
		copy
	);
}

const stop = (reason: string, relink = false): SendResult => ({
	kind: "refused",
	reason,
	relink,
	retry: false,
});

/** The automatic check has not read the post yet, so nothing was sent. */
interface Waiting {
	kind: "waiting";
}

interface Attempt {
	config: SocialLinksConfig;
	deps: SocialLinksDeps;
	job: CrossPostJobRecord;
	leaseToken: string;
	store: SocialLinksStore;
}

/** Checks again what may have changed since the post, then sends it. */
async function attempt(input: Attempt): Promise<SendResult | Waiting> {
	const { config, deps, job, leaseToken, store } = input;
	const post = await deps.readPost(job.postId, job.userId);
	if (!post) {
		return stop("The post is no longer public here.");
	}
	// Like the alerts: a copy cannot be taken back when the post is held.
	if (post.waitsUntil && post.waitsUntil > deps.now()) {
		return { kind: "waiting" };
	}
	if (!(await deps.isPro(job.userId))) {
		return stop("Linked accounts come with Pro.");
	}
	const account = await store.findAccount(job.userId, job.accountKey);
	if (!account) {
		return stop("This account is no longer linked.");
	}
	if (account.needsRelink) {
		return stop("Link the account again, then retry.");
	}
	let posting = false;
	try {
		const result = await send(
			account,
			{
				createdAt: job.createdAt,
				key: job.id,
				maybeSent: job.maybeSent,
				postUrl: `${config.siteUrl}/posts/${job.postId}`,
				startPosting: async () => {
					posting = await store.startPosting(job.id, leaseToken);
					return posting;
				},
				text: plainPostText(post.body),
			},
			config,
			deps
		);
		if (result.kind === "refused" && result.relink) {
			await store.markNeedsRelink(account);
		}
		return result;
	} catch (error) {
		if (error instanceof SecretBoxError) {
			await store.markNeedsRelink(account);
			return stop("Link the account again, then retry.", true);
		}
		if (posting) {
			logProblem(error);
			return { kind: "unknown" };
		}
		throw error;
	}
}

function logProblem(error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[social-links] copy failed: ${name}`);
}

function resultOf(
	sent: Exclude<SendResult, { kind: "dropped" }> | Waiting,
	job: CrossPostJobRecord,
	now: Date
): CrossPostResult {
	if (sent.kind === "sent") {
		return { status: "sent", url: sent.url };
	}
	if (sent.kind === "waiting") {
		return {
			nextAttemptAt: new Date(now.getTime() + CHECK_WAIT_MS),
			reason: WAITING_REASON,
			status: "queued",
			untried: true,
		};
	}
	if (sent.kind === "unknown") {
		return { reason: UNKNOWN_REASON, status: "unknown" };
	}
	const wait = RETRY_WAITS_MS[job.attempts - 1];
	if (!sent.retry || wait === undefined) {
		return { reason: sent.reason, status: "failed" };
	}
	return {
		nextAttemptAt: new Date(now.getTime() + wait),
		reason: sent.reason,
		status: "queued",
	};
}

async function run(input: Attempt): Promise<void> {
	let result: SendResult | Waiting;
	try {
		result = await attempt(input);
	} catch (error) {
		// Before the post request: a database or billing problem of ours.
		logProblem(error);
		result = { kind: "refused", reason: OUR_PROBLEM, retry: true };
	}
	if (result.kind !== "dropped") {
		await input.store.finishJob(
			input.job.id,
			input.leaseToken,
			resultOf(result, input.job, input.deps.now())
		);
	}
}

/** Sends every copy that is due, a few at a time, and answers how many. */
export async function runCrossPosts(
	deps: SocialLinksDeps,
	stopping: () => boolean = serverStop.stopping
): Promise<number> {
	const config = deps.config();
	if (!config) {
		return 0;
	}
	const store = await deps.store();
	await store.releaseExpired(deps.now(), UNKNOWN_REASON);
	let taken = 0;
	const lane = async () => {
		// When the server stops, what is still due waits for the next one.
		while (!stopping()) {
			const now = deps.now();
			const leaseToken = crypto.randomUUID();
			const job = await store.claimJob(
				leaseToken,
				now,
				new Date(now.getTime() + LEASE_MS)
			);
			if (!job) {
				return;
			}
			taken += 1;
			await run({ config, deps, job, leaseToken, store });
		}
	};
	await Promise.all(Array.from({ length: LANES }, lane));
	return taken;
}
