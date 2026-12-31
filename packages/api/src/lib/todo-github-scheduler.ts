import { serverStop } from "@updatenight/config/server-stop";
import { todoGithubOn } from "./todo-github.ts";

/**
 * Runs the todo import (todo-github-sync.ts) from inside the API server.
 * Every ten minutes it takes the members who are due. It starts only while
 * the import is switched on for this server (todoGithubOn).
 */

export const TODO_TICK_MS = 10 * 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const TODO_FIRST_TICK_MS = 5 * 60 * 1000;

export interface TodoSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<{
		checked: number;
		failed: number;
		imported: number;
		limited: boolean;
	}>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startTodoGithub(deps: TodoSchedulerDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const stats = await deps.run();
			if (stats.imported > 0 || stats.failed > 0 || stats.limited) {
				const slowed = stats.limited ? ", stopped at the GitHub limit" : "";
				deps.log(
					`todos: ${stats.checked} members, ${stats.imported} items added, ${stats.failed} failed${slowed}`
				);
			}
		} catch (error) {
			deps.log(
				`todos: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(TODO_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(TODO_FIRST_TICK_MS);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}

export async function startTodoGithubInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!todoGithubOn(source)) {
		return;
	}
	const { connectedDb } = await import("./connected-db.ts");
	const { liveTodoSyncDeps, syncDueTodos } = await import(
		"./todo-github-sync.ts"
	);
	const deps = liveTodoSyncDeps(source);
	startTodoGithub({
		run: async () => {
			await connectedDb();
			return await syncDueTodos(deps);
		},
		log: (line) => console.info(`[todos] ${line}`),
		setTimer: serverStop.setTimer,
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
