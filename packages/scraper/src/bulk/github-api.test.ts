import { describe, expect, test } from "bun:test";
import {
	GithubApiRateLimitError,
	githubJson,
	githubVerdict,
} from "./github-api.ts";

const NOW = Date.parse("2026-12-15T00:00:00.000Z");

const headers = (values: Record<string, string> = {}) => new Headers(values);

describe("githubVerdict", () => {
	test("the hourly rate limit stops with its reset time", () => {
		expect(
			githubVerdict(
				403,
				headers({
					"x-ratelimit-remaining": "0",
					"x-ratelimit-reset": "1796000000",
				}),
				"API rate limit exceeded",
				0,
				NOW
			)
		).toEqual({
			kind: "limit",
			resetAt: new Date("2026-11-30T00:53:20.000Z"),
		});
		expect(githubVerdict(429, headers(), "", 0, NOW)).toEqual({
			kind: "limit",
			resetAt: null,
		});
	});

	test("a short secondary rate limit waits as asked, a long one stops", () => {
		expect(
			githubVerdict(403, headers({ "retry-after": "20" }), "", 0, NOW)
		).toEqual({ kind: "retry", pauseMs: 20_000 });
		expect(
			githubVerdict(
				403,
				headers(),
				"You have exceeded a secondary rate limit",
				1,
				NOW
			)
		).toEqual({ kind: "retry", pauseMs: 4000 });
		expect(
			githubVerdict(429, headers({ "retry-after": "600" }), "", 0, NOW)
		).toEqual({ kind: "limit", resetAt: new Date(NOW + 600_000) });
		// No tries left: stop instead of failing the row.
		expect(
			githubVerdict(403, headers({ "retry-after": "5" }), "", 2, NOW)
		).toEqual({ kind: "limit", resetAt: new Date(NOW + 5000) });
	});

	test("a server error is tried twice more, then given back", () => {
		expect(githubVerdict(502, headers(), "", 0, NOW)).toEqual({
			kind: "retry",
			pauseMs: 1000,
		});
		expect(githubVerdict(503, headers(), "", 1, NOW)).toEqual({
			kind: "retry",
			pauseMs: 4000,
		});
		expect(githubVerdict(500, headers(), "", 2, NOW)).toEqual({
			kind: "final",
		});
	});

	test("not found, gone, blocked and plain 403 answers are final", () => {
		for (const status of [401, 403, 404, 410, 451]) {
			expect(githubVerdict(status, headers(), "", 0, NOW)).toEqual({
				kind: "final",
			});
		}
	});
});

describe("githubJson", () => {
	function scripted(answers: Array<Response | Error>) {
		const pauses: number[] = [];
		let calls = 0;
		const deps = {
			fetch: (() => {
				const answer = answers[Math.min(calls, answers.length - 1)];
				calls++;
				return answer instanceof Error
					? Promise.reject(answer)
					: Promise.resolve(answer?.clone());
			}) as unknown as typeof fetch,
			sleep: (ms: number) => {
				pauses.push(ms);
				return Promise.resolve();
			},
		};
		return { deps, pauses, calls: () => calls };
	}

	test("a network error or timeout is tried again after a pause", async () => {
		const run = scripted([
			new Error("socket hang up"),
			new Error("The operation timed out."),
			Response.json({ full_name: "acme/tool" }),
		]);
		expect(await githubJson("/repos/acme/tool", run.deps)).toEqual({
			status: 200,
			body: { full_name: "acme/tool" },
		});
		expect(run.pauses).toEqual([1000, 4000]);
	});

	test("the third network error is thrown", async () => {
		const run = scripted([new Error("socket hang up")]);
		await expect(githubJson("/repos/acme/tool", run.deps)).rejects.toThrow(
			"socket hang up"
		);
		expect(run.calls()).toBe(3);
	});

	test("a final answer comes back with GitHub's message", async () => {
		const run = scripted([
			Response.json({ message: "Repository access blocked" }, { status: 403 }),
		]);
		expect(await githubJson("/repos/acme/tos", run.deps)).toEqual({
			status: 403,
			body: null,
			message: "Repository access blocked",
		});
		expect(run.pauses).toEqual([]);
	});

	test("the rate limit is thrown at once", async () => {
		const run = scripted([
			new Response("", {
				status: 403,
				headers: { "x-ratelimit-remaining": "0" },
			}),
		]);
		await expect(
			githubJson("/repos/acme/tool", run.deps)
		).rejects.toBeInstanceOf(GithubApiRateLimitError);
		expect(run.calls()).toBe(1);
	});
});
