import { describe, expect, it } from "bun:test";
import {
	type AgentTaskView,
	agentStepCount,
	agentStepLabel,
} from "@updatenight/types/agent";
import {
	compareToolsInput,
	entryDetail,
	linkContent,
	newsItem,
	openEntryInput,
	postItem,
	readLinkInput,
} from "./agent-site-tools.ts";
import {
	runTaskInput,
	TASK_STALE_MS,
	TASK_STOPPED,
	type TaskRow,
	taskIdSchema,
	taskRecord,
	taskView,
} from "./agent-tasks.ts";

describe("the agent's site tools", () => {
	it("shapes a story and a post with the path of their page", () => {
		expect(
			newsItem({
				_id: "n1",
				postedAt: new Date("2026-12-19T08:00:00Z"),
				sourceName: "The Verge",
				summary: "A **new** model [ships](https://example.test).",
				title: "Model ships",
			})
		).toEqual({
			path: "/news/n1",
			postedAt: "2026-12-19T08:00:00.000Z",
			source: "The Verge",
			summary: "A new model ships.",
			title: "Model ships",
		});
		expect(
			postItem({
				_id: "p1",
				authorHandle: "ana",
				authorName: "Ana",
				body: "Shipped my MCP server",
				createdAt: "2026-12-18T00:00:00Z",
			})
		).toEqual({
			author: "Ana (@ana)",
			createdAt: "2026-12-18T00:00:00.000Z",
			excerpt: "Shipped my MCP server",
			path: "/posts/p1",
		});
	});

	it("gives an entry's details with its page, stars and clipped text", () => {
		const detail = entryDetail(
			{
				description: "word ".repeat(400),
				github: { stars: 1200 },
				homepageUrl: "https://atlas.example",
				kind: "tool",
				name: "Vector Atlas",
				pricing: "free",
				slug: "vector-atlas",
				tags: ["a", "b", "c", "d", "e", "f", "g", "h", "i"],
			},
			100
		);
		expect(detail.path).toBe("/tools/vector-atlas");
		expect(detail.stars).toBe(1200);
		expect(detail.description.length).toBeLessThanOrEqual(100);
		expect(detail.tags).toHaveLength(8);
		expect(detail.repoUrl).toBeNull();
	});

	it("reads a page's title and text without its scripts", () => {
		const page = linkContent(
			"https://example.test",
			"<html><head><title>Docs &amp; guides</title><script>evil()</script></head><body><p>Hello</p> world</body></html>"
		);
		expect(page.title).toBe("Docs & guides");
		expect(page.text).not.toContain("evil");
		expect(page.text).toContain("Hello world");
	});

	it("takes only well formed inputs", () => {
		expect(openEntryInput.safeParse({ slug: "../admin" }).success).toBe(false);
		expect(compareToolsInput.safeParse({ slugs: ["one"] }).success).toBe(false);
		expect(
			compareToolsInput.safeParse({ slugs: ["a", "b", "c", "d", "e"] }).success
		).toBe(false);
		expect(readLinkInput.safeParse({ url: "not a link" }).success).toBe(false);
		expect(taskIdSchema.safeParse("call_1:2").success).toBe(true);
		expect(taskIdSchema.safeParse("../x").success).toBe(false);
		expect(
			runTaskInput.safeParse({ title: "Hi", instructions: "Look it up." })
				.success
		).toBe(false);
	});

	it("labels each step as it runs and once done, and counts what it found", () => {
		expect(agentStepLabel("searchNews", {})).toBe("Read the latest news");
		expect(agentStepLabel("searchNews", { query: "MCP" }, true)).toBe(
			'Searching the news for "MCP"'
		);
		expect(agentStepLabel("compareTools", { slugs: ["bun", "deno"] })).toBe(
			"Compared bun, deno"
		);
		expect(
			agentStepLabel("readLink", { url: "https://www.example.test/a" })
		).toBe("Read example.test");
		expect(agentStepCount({ posts: [1, 2] })).toBe(2);
		expect(agentStepCount({ error: "No." })).toBeNull();
	});
});

describe("a task record", () => {
	const row: TaskRow = {
		createdAt: new Date("2026-12-20T10:00:00Z"),
		result: "Found three.",
		state: "running",
		steps: [{ failed: false, label: "Searched the directory", tool: "x" }],
		taskId: "call-1",
		title: "Vector databases",
		updatedAt: new Date("2026-12-20T10:00:05Z"),
	};

	it("shows a running task as running while it is fresh", () => {
		const view: AgentTaskView = taskView(row, row.updatedAt.getTime() + 1000);
		expect(view.state).toBe("running");
		expect(view.error).toBeNull();
		expect(view.startedAt).toBe("2026-12-20T10:00:00.000Z");
	});

	it("shows a running task past its time as failed, stopped", () => {
		const view = taskView(row, row.updatedAt.getTime() + TASK_STALE_MS + 1);
		expect(view.state).toBe("failed");
		expect(view.error).toBe(TASK_STOPPED);
		expect(taskRecord(view).result).toBe(TASK_STOPPED);
	});
});
