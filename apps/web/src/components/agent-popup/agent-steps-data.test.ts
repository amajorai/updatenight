import { describe, expect, it } from "bun:test";
import {
	countLine,
	isStepPart,
	parseTaskView,
	stepLinks,
	stepView,
	TASK_NOT_STARTED,
	TASK_TOOL,
	taskCardView,
} from "./agent-steps-data";

describe("a read step in the chat", () => {
	it("knows the read tools and not the others", () => {
		expect(isStepPart("tool-searchNews")).toBe(true);
		expect(isStepPart("tool-createPost")).toBe(false);
		expect(isStepPart(TASK_TOOL)).toBe(false);
	});

	it("shows what it found, with the site's pages in this tab", () => {
		const step = stepView({
			input: { query: "vectors" },
			output: {
				results: [
					{
						name: "Vector Atlas",
						path: "/tools/vector-atlas",
						tagline: "Maps",
					},
					{ name: "No page", path: null, tagline: "" },
				],
			},
			state: "output-available",
			type: "tool-searchCatalog",
		});
		expect(step).toEqual({
			count: 2,
			error: null,
			label: 'Searched the directory for "vectors"',
			links: [
				{
					detail: "Maps",
					external: false,
					href: "/tools/vector-atlas",
					label: "Vector Atlas",
				},
			],
			status: "done",
		});
	});

	it("opens a read link off the site and drops unsafe addresses", () => {
		expect(
			stepLinks({ text: "", title: "Docs", url: "https://example.test/a" })
		).toEqual([
			{
				detail: "",
				external: true,
				href: "https://example.test/a",
				label: "Docs",
			},
		]);
		expect(
			stepLinks({
				news: [
					{ path: "javascript:alert(1)", title: "Bad" },
					{ path: "//evil.test", title: "Also bad" },
				],
			})
		).toEqual([]);
	});

	it("runs while the answer streams and stops with it", () => {
		const part = {
			input: {},
			state: "input-available",
			type: "tool-searchNews",
		};
		expect(stepView(part, "streaming")).toMatchObject({
			label: "Reading the latest news",
			status: "running",
		});
		expect(stepView(part, "ready")).toMatchObject({
			label: "Read the latest news",
			status: "stopped",
		});
	});

	it("shows a failed read as failed", () => {
		expect(
			stepView({
				input: { url: "https://example.test" },
				output: { error: "I could not read that page." },
				state: "output-available",
				type: "tool-readLink",
			})
		).toMatchObject({ error: "I could not read that page.", status: "failed" });
		expect(countLine(0)).toBe("Nothing found");
		expect(countLine(3)).toBe("3 found");
		expect(countLine(null)).toBe("");
	});
});

describe("a task card", () => {
	const part = {
		input: { instructions: "Find vector databases.", title: "Vector DBs" },
		state: "input-available",
		toolCallId: "call-1",
		type: TASK_TOOL,
	};

	it("reads a saved task and skips its bad steps", () => {
		const task = parseTaskView({
			error: null,
			finishedAt: null,
			result: "",
			startedAt: "2026-12-20T10:00:00.000Z",
			state: "running",
			steps: [{ failed: false, label: "Searched", tool: "x", count: 2 }, 7],
			taskId: "call-1",
			title: "Vector DBs",
		});
		expect(task?.steps).toEqual([
			{ count: 2, failed: false, label: "Searched", tool: "x" },
		]);
		expect(parseTaskView({ state: "lost", taskId: "x", title: "y" })).toBe(
			null
		);
	});

	it("runs until the saved task or the answer says otherwise", () => {
		expect(taskCardView(part, undefined, false)).toMatchObject({
			state: "running",
			title: "Vector DBs",
		});
		expect(
			taskCardView(
				{ ...part, output: { result: "Three.", state: "done" } },
				null,
				true
			)
		).toMatchObject({ result: "Three.", state: "done" });
		expect(taskCardView(part, null, true)).toMatchObject({
			error: TASK_NOT_STARTED,
			state: "failed",
		});
	});
});
