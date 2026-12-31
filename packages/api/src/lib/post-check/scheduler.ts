import { serverStop } from "@updatenight/config/server-stop";
import { type EnvSource, postCheckConfig } from "./config.ts";
import type { PostCheckStats } from "./job.ts";

/**
 * Runs the automatic post check (job.ts) from inside the API server, about
 * every half minute. It starts only while the check is switched on. Two
 * servers doing the same run only ask about a post twice.
 */

export const POST_CHECK_TICK_MS = 30 * 1000;
/** Wait after server start, so a deploy settles first. */
export const POST_CHECK_FIRST_TICK_MS = 60 * 1000;

export interface PostCheckSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<PostCheckStats>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startPostCheck(deps: PostCheckSchedulerDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const stats = await deps.run();
			if (stats.held > 0 || stats.failed > 0) {
				deps.log(
					`${stats.checked} checked, ${stats.held} held, ${stats.failed} failed`
				);
			}
		} catch (error) {
			deps.log(
				`run failed: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(POST_CHECK_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(POST_CHECK_FIRST_TICK_MS);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}

/** Returns whether the check started. */
export async function startPostCheckInServer(
	source: EnvSource = process.env
): Promise<boolean> {
	const config = postCheckConfig(source);
	if (!config) {
		return false;
	}
	const [
		{ connectedDb },
		{ askAboutPost, modelAnswers },
		{ checkNewPosts },
		store,
	] = await Promise.all([
		import("../connected-db.ts"),
		import("./ask.ts"),
		import("./job.ts"),
		import("./store.ts"),
	]);
	const log = (line: string) => console.info(`[post-check] ${line}`);
	startPostCheck({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log,
		run: async () => {
			await connectedDb();
			return await checkNewPosts({
				answers: () => modelAnswers(config),
				ask: (text) => askAboutPost(config, text),
				log,
				now: () => new Date(),
				store: store.postCheckStore,
			});
		},
		setTimer: serverStop.setTimer,
	});
	return true;
}
