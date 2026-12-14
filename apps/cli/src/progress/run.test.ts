import { describe, expect, test } from "bun:test";
import type { ProgressDraft } from "@updatenight/types/progress";
import type { UsageDayRow } from "@updatenight/types/usage";
import { DraftRejectedError, type ProgressApi } from "./api.ts";
import type { GitActivity } from "./git.ts";
import {
	type ProgressDeps,
	type ProgressRunOptions,
	projectUsage,
	runProgress,
	runProgressReview,
} from "./run.ts";

const NOW = new Date(2026, 11, 14, 18);
const OPTIONS: ProgressRunOptions = {
	days: 1,
	directory: ".",
	json: false,
	project: null,
	save: false,
	usage: true,
};
const ACTIVITY: GitActivity = {
	commits: [
		{ hash: "a", subject: "feat(web): add CSV export", time: NOW.getTime() },
		{ hash: "b", subject: "fix: stop double posts", time: NOW.getTime() - 1 },
	],
	repoName: "billing",
};

const usageRow = (overrides: Partial<UsageDayRow>): UsageDayRow => ({
	cacheReadTokens: 0,
	cacheWriteTokens: 0,
	costUsd: 0,
	day: "2026-12-14",
	inputTokens: 1000,
	model: "claude-opus-5-5",
	outputTokens: 0,
	project: "billing",
	tool: "claude-code",
	...overrides,
});

interface Harness {
	readonly calls: string[];
	readonly deps: ProgressDeps;
	readonly out: string[];
}

const draftOf = (id: string, body: string): ProgressDraft => ({
	body,
	createdAt: "2026-12-14T09:00:00.000Z",
	id,
	project: "billing",
	source: "cli",
});

const harness = (options: {
	answers?: string[];
	edits?: string[];
	interactive?: boolean;
	saved?: ProgressDraft[];
	token?: string | null;
	rejectFirstCreate?: boolean;
}): Harness => {
	const answers = [...(options.answers ?? [])];
	const edits = [...(options.edits ?? [])];
	const out: string[] = [];
	const calls: string[] = [];
	let rejectCreate = options.rejectFirstCreate ?? false;
	const api: ProgressApi = {
		approve: (id, body) => {
			calls.push(`approve ${id}${body === undefined ? "" : ` ${body}`}`);
			return Promise.resolve({
				postId: "p1",
				postUrl: "https://updatenight.com/posts/p1",
			});
		},
		create: (body, project) => {
			calls.push(`create ${project}`);
			if (rejectCreate) {
				rejectCreate = false;
				return Promise.reject(
					new DraftRejectedError(
						[{ code: "hype", message: "Drop the hype." }],
						"Drop the hype.",
					),
				);
			}
			return Promise.resolve(draftOf("d1", body));
		},
		discard: (id) => {
			calls.push(`discard ${id}`);
			return Promise.resolve();
		},
		list: () => Promise.resolve(options.saved ?? []),
	};
	return {
		calls,
		deps: {
			api: () => api,
			io: {
				ask: (question) => {
					out.push(`? ${question}`);
					return Promise.resolve(answers.shift() ?? "");
				},
				edit: () => Promise.resolve(edits.shift() ?? ""),
				interactive: options.interactive ?? true,
				write: (line) => out.push(line),
			},
			now: NOW,
			readActivity: () => Promise.resolve(ACTIVITY),
			readUsage: () =>
				Promise.resolve([
					usageRow({}),
					usageRow({ inputTokens: 3000, tool: "codex" }),
					usageRow({ inputTokens: 99_000, project: "other-project" }),
				]),
			token: options.token === undefined ? "token-1" : options.token,
		},
		out,
	};
};

describe("projectUsage", () => {
	test("adds up one project's tokens, tools with the most first", () => {
		expect(
			projectUsage(
				[
					usageRow({}),
					usageRow({ inputTokens: 3000, tool: "codex" }),
					usageRow({ project: "elsewhere" }),
				],
				"billing",
			),
		).toEqual({ tokens: 4000, tools: ["Codex", "Claude Code"] });
		expect(projectUsage([], "billing")).toBeNull();
	});
});

describe("runProgress", () => {
	test("posts only after the person answers yes", async () => {
		const { calls, deps, out } = harness({ answers: ["y"] });
		await runProgress(OPTIONS, deps);

		const text = out.join("\n");
		expect(text).toContain("Draft (not posted)");
		expect(text).toContain("Shipped in billing today:\n- Add CSV export\n- Stop double posts\n2 commits, 4.00K tokens with Codex and Claude Code.");
		expect(text).toContain("Nothing is sent until you say so.");
		expect(calls).toEqual(["create billing", "approve d1"]);
		expect(out.at(-1)).toBe("Posted: https://updatenight.com/posts/p1");
	});

	test("sends nothing when the person says no or closes the prompt", async () => {
		for (const answer of ["n", ""]) {
			const { calls, deps, out } = harness({ answers: [answer] });
			await runProgress(OPTIONS, deps);
			expect(calls).toEqual([]);
			expect(out.at(-1)).toBe("Not posted.");
		}
	});

	test("posts the edited text, and only once it meets the rules", async () => {
		const { calls, deps, out } = harness({
			answers: ["e", "y", "e", "y"],
			edits: ["Amazing!!!", "Shipped the CSV export for billing."],
		});
		await runProgress(OPTIONS, deps);

		expect(out.join("\n")).toContain("Fix before posting:");
		expect(calls).toEqual(["create billing", "approve d1"]);
		expect(out.join("\n")).toContain("Shipped the CSV export for billing.");
	});

	test("shows the API's reasons and asks again when it refuses", async () => {
		const { calls, deps, out } = harness({
			answers: ["y", "y"],
			rejectFirstCreate: true,
		});
		await runProgress(OPTIONS, deps);
		expect(out).toContain("Drop the hype.");
		expect(calls).toEqual(["create billing", "create billing", "approve d1"]);
	});

	test("never posts without a terminal, even with a token", async () => {
		const { calls, deps, out } = harness({ interactive: false });
		await runProgress(OPTIONS, deps);
		expect(calls).toEqual([]);
		expect(out.at(-1)).toContain("Not posted. Run un progress in a terminal");
	});

	test("--save keeps a draft without posting it", async () => {
		const { calls, deps, out } = harness({ interactive: false });
		await runProgress({ ...OPTIONS, save: true }, deps);
		expect(calls).toEqual(["create billing"]);
		expect(out.at(-1)).toContain("Nothing was posted. Run un progress review");
	});

	test("--json prints the draft and sends nothing", async () => {
		const { calls, deps, out } = harness({ interactive: false });
		await runProgress({ ...OPTIONS, json: true, usage: false }, deps);
		const printed = JSON.parse(out[0] ?? "{}") as {
			body: string;
			commits: number;
			usage: unknown;
		};
		expect(printed.commits).toBe(2);
		expect(printed.usage).toBeNull();
		expect(printed.body.endsWith("2 commits.")).toBe(true);
		expect(calls).toEqual([]);
	});

	test("signed out: shows the draft and says how to sign in", async () => {
		const { calls, deps, out } = harness({ token: null });
		await runProgress(OPTIONS, deps);
		expect(calls).toEqual([]);
		expect(out.at(-1)).toContain("Run un login first");
	});

	test("says so when there are no commits", async () => {
		const { deps, out } = harness({});
		await runProgress(OPTIONS, {
			...deps,
			readActivity: () => Promise.resolve({ commits: [], repoName: "billing" }),
		});
		expect(out).toEqual([
			"No commits by you in billing today. Try a longer window, for example --days 7.",
		]);
	});
});

describe("runProgressReview", () => {
	test("posts, discards or skips each saved draft on the person's word", async () => {
		const { calls, deps, out } = harness({
			answers: ["y", "d", "s", "e", "y"],
			edits: ["Shipped the invoice PDF for billing."],
			saved: [
				draftOf("d1", "Shipped the CSV export for billing."),
				draftOf("d2", "Fixed the rounding bug in billing."),
				draftOf("d3", "Moved billing to the new queue."),
				draftOf("d4", "Shipped the invoice page for billing."),
			],
		});
		await runProgressReview(deps);
		expect(calls).toEqual([
			"approve d1",
			"discard d2",
			"approve d4 Shipped the invoice PDF for billing.",
		]);
		expect(out.at(-1)).toBe("Done. Posted 2 of 4.");
	});

	test("refuses to run without a terminal", async () => {
		const { deps } = harness({ interactive: false });
		await expect(runProgressReview(deps)).rejects.toThrow("Run it in a terminal");
	});
});
