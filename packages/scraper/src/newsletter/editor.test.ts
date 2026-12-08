import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import {
	AiBackendConfigError,
	OpenCodeLimitError,
	parseJsonAnswer,
} from "@updatenight/ai";
import { ISSUE_SIZES } from "./config.ts";
import {
	type AiPause,
	buildPrompt,
	type EditorAnswer,
	type EditorDeps,
	type WriteIssueInput,
	writeIssue,
} from "./editor.ts";
import { candidatesFixture } from "./select-fixtures.ts";
import { bannedReason, EM_DASH } from "./select-text.ts";
import { TEXT_MAX } from "./select-wording.ts";

const NOW = new Date("2026-12-05T02:00:00.000Z");

function input(writer: "ai" | "rules" = "ai"): WriteIssueInput {
	return {
		candidates: candidatesFixture(),
		kind: "weekly",
		periodKey: "2026-12-05",
		settings: { writer },
	};
}

function goodAnswer(): EditorAnswer {
	return {
		subject: "Example Labs ships its agent runtime",
		preheader: "A funding round, a registry and six tools for agents.",
		intro:
			"Example Labs shipped its agent runtime with sandboxed tool calls. The rest of the week was about funding and registries.",
		picks: [
			...Array.from({ length: 7 }, (_, i) => ({
				id: `N${i + 1}`,
				blurb: `Sandboxed tool calls arrive without extra setup for teams running agents, story ${i + 1}.`,
			})),
			...Array.from({ length: 6 }, (_, i) => ({
				id: `T${i + 1}`,
				blurb:
					"Searches code, docs and logs from one binary, with an MCP server for agents.",
			})),
		],
	};
}

interface Stub {
	calls: number;
	deps: EditorDeps;
	logs: string[];
	pause: AiPause;
}

/** Deps whose model answers `answer` (text is parsed like the real call). */
function stub(answer: unknown, options: { modelError?: Error } = {}): Stub {
	const state: Stub = {
		calls: 0,
		logs: [],
		pause: { until: null },
		deps: undefined as unknown as EditorDeps,
	};
	state.deps = {
		ask: (_prompt, _system, schema) => {
			state.calls++;
			if (answer instanceof Error) {
				return Promise.reject(answer);
			}
			const raw = typeof answer === "string" ? parseJsonAnswer(answer) : answer;
			return Promise.resolve(schema.parse(raw));
		},
		log: (message) => state.logs.push(message),
		modelId: () => {
			if (options.modelError) {
				throw options.modelError;
			}
			return "test-model";
		},
		now: () => NOW,
		pause: state.pause,
	};
	return state;
}

describe("writeIssue with the model", () => {
	it("uses a valid answer and stores the model", async () => {
		const model = stub(goodAnswer());
		const written = await writeIssue(input(), model.deps);
		expect(written.writer).toBe("ai");
		expect(written.writerModel).toBe("test-model");
		expect(written.content.subject).toBe(
			"Example Labs ships its agent runtime"
		);
		expect(written.content.news).toHaveLength(ISSUE_SIZES.weekly.news);
		expect(written.content.tools).toHaveLength(ISSUE_SIZES.weekly.tools);
		expect(written.content.tools[0]?.blurb).toContain("one binary");
	});

	it("keeps every link and picture from the stored rows", async () => {
		const written = await writeIssue(input(), stub(goodAnswer()).deps);
		const candidates = candidatesFixture();
		const urls = new Set([
			...candidates.tools.map((tool) => tool.url),
			...candidates.news.map((story) => story.sourceUrl),
		]);
		for (const pick of [...written.content.tools, ...written.content.news]) {
			const url = "sourceUrl" in pick ? pick.sourceUrl : pick.url;
			expect(urls.has(url)).toBe(true);
		}
	});

	it("throws the whole answer away for an unknown id", async () => {
		const answer = goodAnswer();
		answer.picks[0] = { id: "N99", blurb: "Made up." };
		const model = stub(answer);
		const written = await writeIssue(input(), model.deps);
		expect(written.writer).toBe("rules");
		expect(written.writerModel).toBeNull();
		expect(model.logs[0]).toContain("N99");
	});

	it("throws the whole answer away for a blurb over the limit", async () => {
		const answer = goodAnswer();
		answer.picks[1] = { id: "N2", blurb: "word ".repeat(TEXT_MAX.blurb) };
		expect((await writeIssue(input(), stub(answer).deps)).writer).toBe("rules");
	});

	it("throws the whole answer away for an empty subject", async () => {
		const answer = { ...goodAnswer(), subject: "  " };
		expect((await writeIssue(input(), stub(answer).deps)).writer).toBe("rules");
	});

	it("throws the whole answer away when it is not JSON", async () => {
		const model = stub("Sure, here is the issue you asked for.");
		const written = await writeIssue(input(), model.deps);
		expect(written.writer).toBe("rules");
		expect(model.calls).toBe(1);
	});

	it("throws the whole answer away when it picks more than the issue holds", async () => {
		const answer = goodAnswer();
		answer.picks.push({ id: "N8", blurb: "One more story." });
		expect((await writeIssue(input(), stub(answer).deps)).writer).toBe("rules");
	});

	it("falls back to the rules wording for one blurb with a banned word", async () => {
		const answer = goodAnswer();
		answer.picks[0] = {
			id: "N1",
			blurb: "This game-changing runtime will supercharge agents.",
		};
		const written = await writeIssue(input(), stub(answer).deps);
		expect(written.writer).toBe("ai");
		const first = written.content.news[0]?.blurb ?? "";
		expect(bannedReason(first)).toBeNull();
		expect(first).toBe(candidatesFixture().news[0]?.whyItMatters);
		expect(written.content.news[1]?.blurb).toContain("story 2");
	});

	it("falls back for a blurb with a number that is not in the facts", async () => {
		const answer = goodAnswer();
		answer.picks[7] = { id: "T1", blurb: "Used by 90,000 teams for search." };
		const written = await writeIssue(input(), stub(answer).deps);
		expect(written.content.tools[0]?.blurb).not.toContain("90,000");
	});

	it("replaces a question subject with the rules subject", async () => {
		const answer = {
			...goodAnswer(),
			subject: "Is this the runtime agents need?",
		};
		const written = await writeIssue(input(), stub(answer).deps);
		expect(written.content.subject.endsWith("?")).toBe(false);
	});

	it("falls back to the rules at the model's limit and pauses until it resets", async () => {
		const retryAt = new Date(NOW.getTime() + 3_600_000);
		const model = stub(new OpenCodeLimitError(retryAt));
		const first = await writeIssue(input(), model.deps);
		expect(first.writer).toBe("rules");
		expect(model.pause.until).toEqual(retryAt);
		const second = await writeIssue(input(), model.deps);
		expect(second.writer).toBe("rules");
		expect(model.calls).toBe(1);
	});

	it("falls back to the rules when the model is not configured", async () => {
		const model = stub(goodAnswer(), {
			modelError: new AiBackendConfigError("AI_BACKEND is not known"),
		});
		const written = await writeIssue(input(), model.deps);
		expect(written.writer).toBe("rules");
		expect(model.calls).toBe(0);
	});

	it("never asks the model with the rules writer", async () => {
		const model = stub(goodAnswer());
		const written = await writeIssue(input("rules"), model.deps);
		expect(written.writer).toBe("rules");
		expect(model.calls).toBe(0);
	});
});

describe("the prompt", () => {
	it("lists every candidate with its id and facts", () => {
		const prompt = buildPrompt(input());
		expect(prompt).toContain("N1. ");
		expect(prompt).toContain("T12. ");
		expect(prompt).toContain("Why it matters:");
		expect(prompt).toContain("1,200 GitHub stars");
		expect(prompt).not.toContain(EM_DASH);
	});
});

describe("the rules writer", () => {
	it("writes a full issue that keeps the text rules", async () => {
		const written = await writeIssue(input("rules"), stub(goodAnswer()).deps);
		const { content } = written;
		expect(content.subject.length).toBeLessThan(60);
		expect(content.subject.endsWith("?")).toBe(false);
		expect(content.intro.length).toBeGreaterThan(40);
		const texts = [
			content.subject,
			content.preheader,
			content.intro,
			...content.tools.map((tool) => tool.blurb),
			...content.news.map((story) => story.blurb),
		];
		for (const text of texts) {
			expect(bannedReason(text)).toBeNull();
		}
	});

	it("keeps the weekly's variety of kinds", async () => {
		const candidates = candidatesFixture({
			tools: candidatesFixture().tools.map((tool, i) => ({
				...tool,
				kind: i < 8 ? "mcp" : "skill",
			})),
		});
		const written = await writeIssue(
			{ ...input("rules"), candidates },
			stub(goodAnswer()).deps
		);
		const mcp = written.content.tools.filter((tool) => tool.kind === "mcp");
		expect(mcp.length).toBeLessThanOrEqual(3);
	});
});
