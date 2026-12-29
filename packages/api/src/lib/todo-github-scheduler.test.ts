import { describe, expect, it, mock } from "bun:test";
import {
	startTodoGithub,
	startTodoGithubInServer,
	TODO_FIRST_TICK_MS,
	TODO_TICK_MS,
} from "./todo-github-scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const QUIET = { checked: 0, failed: 0, imported: 0, limited: false };

function scheduler(run: () => Promise<typeof QUIET>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startTodoGithub({
		clearTimer: () => undefined,
		log: (line) => lines.push(line),
		run,
		setTimer: (work, ms) => {
			timers.push({ ms, work });
			return timers.length;
		},
	});
	return { ...started, lines, timers };
}

describe("the todo import in the server", () => {
	it("waits after the start, then runs every ten minutes", async () => {
		const run = mock(async () => QUIET);
		const { lines, stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([TODO_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(TODO_TICK_MS);
		expect(lines).toEqual([]);
		stop();
		timers.at(-1)?.work();
		await flush();
		expect(timers).toHaveLength(2);
	});

	it("goes on after a run that failed", async () => {
		const { lines, timers } = scheduler(() =>
			Promise.reject(new Error("database away"))
		);
		timers[0]?.work();
		await flush();
		expect(lines).toEqual(["todos: database away"]);
		expect(timers).toHaveLength(2);
	});

	it("does nothing on a server without the switch", async () => {
		await startTodoGithubInServer({ GITHUB_PUBLIC_TOKEN: "test-token" });
	});
});
