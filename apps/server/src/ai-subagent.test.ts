import { beforeEach, describe, expect, it } from "bun:test";
import { fakeAgentChat } from "@updatenight/api/test-fixtures/agent-chat";
import type { LanguageModel } from "ai";
import {
	runSubagentTask,
	TASK_BUSY_MESSAGE,
	TASK_FAILED_MESSAGE,
} from "./ai-subagent.ts";

const usage = {
	inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
	outputTokens: { total: 1, text: 1, reasoning: 0 },
};

type Content = Record<string, unknown>[];

function fakeModel(turns: Content[], failure?: Error): LanguageModel {
	let call = 0;
	return {
		specificationVersion: "v3",
		provider: "test",
		modelId: "test-model",
		supportedUrls: {},
		doGenerate: () => {
			if (failure) {
				return Promise.reject(failure);
			}
			const content = turns[Math.min(call, turns.length - 1)] ?? [];
			call++;
			const toolCall = content.some((part) => part.type === "tool-call");
			return Promise.resolve({
				content,
				finishReason: toolCall
					? { unified: "tool-calls", raw: "tool_calls" }
					: { unified: "stop", raw: "stop" },
				usage,
				warnings: [],
			});
		},
		doStream: () => Promise.reject(new Error("not used")),
	} as unknown as LanguageModel;
}

const agent = fakeAgentChat();
const input = {
	title: "Vector databases",
	instructions: "Find vector databases in the directory and sum them up.",
};

function run(model: LanguageModel, taskId = "call-1") {
	return runSubagentTask({
		agent: agent.module as never,
		chatId: "chat-0001",
		input,
		model,
		taskId,
		userId: "person-1",
	});
}

describe("a subagent task", () => {
	beforeEach(() => agent.reset());

	it("runs its read tools, records each step and ends done with its result", async () => {
		const model = fakeModel([
			[
				{
					type: "tool-call",
					toolCallId: "sub-1",
					toolName: "searchCatalog",
					input: JSON.stringify({ query: "vectors" }),
				},
			],
			[{ type: "text", text: "Vector Atlas is the one to look at." }],
		]);

		expect(await run(model)).toEqual({
			state: "done",
			result: "[Vector Atlas](/tools/vector-atlas) is the one to look at.",
		});
		expect(agent.module.startTask).toHaveBeenCalledWith("person-1", {
			chatId: "chat-0001",
			taskId: "call-1",
			title: "Vector databases",
		});
		expect(agent.searchCatalog).toHaveBeenCalledWith({ query: "vectors" });
		expect(agent.module.addTaskStep).toHaveBeenCalledWith(
			"person-1",
			"call-1",
			{
				count: 1,
				failed: false,
				label: 'Searched the directory for "vectors"',
				tool: "searchCatalog",
			}
		);
		expect(agent.tasks.get("person-1/call-1")?.state).toBe("done");
	});

	it("ends failed with a plain message when the model fails", async () => {
		const outcome = await run(fakeModel([], new Error("provider down")));

		expect(outcome).toEqual({ state: "failed", error: TASK_FAILED_MESSAGE });
		expect(agent.module.finishTask).toHaveBeenCalledWith("person-1", "call-1", {
			error: TASK_FAILED_MESSAGE,
		});
	});

	it("runs two at once and no more, also when three start together", async () => {
		const model = fakeModel([[{ type: "text", text: "Done." }]]);
		const outcomes = await Promise.all(
			["call-3", "call-4", "call-5"].map((id) => run(model, id))
		);
		expect(outcomes.map(({ state }) => state)).toEqual([
			"done",
			"done",
			"failed",
		]);
		expect(outcomes[2]?.error).toBe(TASK_BUSY_MESSAGE);
		// Both places are free again.
		expect((await run(model, "call-6")).state).toBe("done");
	});

	it("does not run a task id twice", async () => {
		const model = fakeModel([[{ type: "text", text: "Done." }]]);
		expect((await run(model, "call-2")).state).toBe("done");

		expect(await run(model, "call-2")).toEqual({
			state: "failed",
			error: TASK_FAILED_MESSAGE,
		});
	});
});
