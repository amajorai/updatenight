import type { AgentService } from "@updatenight/api/agent";
import {
	AGENT_READ_TOOL_NAMES,
	AGENT_TASK_TOOL_NAME,
	AGENT_WRITE_TOOL_NAMES,
	type AgentWriteToolOutput,
	type PendingActionData,
} from "@updatenight/types/agent";
import { type ToolSet, tool } from "ai";

/**
 * The tools of the chat agent for one signed-in member. The member's id
 * comes from the session and is closed over here; no tool input names an
 * account. Read tools answer at once. Write tools never change anything when
 * the model calls them: the agent service stores the change as a pending
 * action and the approve card goes to the page as a `data-pending-action`
 * part, unless the member turned asking off for a kind that allows it.
 * In a saved chat the main thread can also hand work to a subagent (runTask),
 * which runs as a task with the read tools only.
 */

type AgentModule = typeof import("@updatenight/api/agent");

export interface RunTaskInput {
	instructions: string;
	title: string;
}

export interface AgentToolsOptions {
	agent: AgentModule;
	/** Sends an approve card to the page. */
	emitCard(card: PendingActionData): void;
	/** Runs a subagent task; left out where a task cannot be kept. */
	runTask?: (input: RunTaskInput, taskId: string) => Promise<unknown>;
	service: AgentService;
	userId: string;
}

const READ_FAILED = { error: "I could not read that right now." };
const WRITE_FAILED: AgentWriteToolOutput = {
	status: "refused",
	message:
		"Something went wrong with this change. Check the Activity tab before asking again.",
};
const TASK_FAILED = {
	state: "failed",
	error: "The task could not start. Answer without it.",
};

/**
 * Runs a tool, logging an unexpected error on the server and handing the
 * model a fixed answer instead, so no internal detail reaches the chat.
 */
async function guarded<T, F>(
	name: string,
	run: () => Promise<T>,
	fallback: F
): Promise<T | F> {
	try {
		return await run();
	} catch (error) {
		console.error(`[/ai] tool ${name} failed:`, error);
		return fallback;
	}
}

/** The read tools alone, for the main thread and for subagents. */
export function agentReadToolSet(agent: AgentModule, userId: string): ToolSet {
	const tools: ToolSet = {};
	for (const name of AGENT_READ_TOOL_NAMES) {
		const readTool = agent.agentReadTools[name];
		tools[name] = tool({
			description: readTool.description,
			inputSchema: readTool.inputSchema,
			execute: (input: unknown) =>
				guarded(name, () => readTool.run(userId, input as never), READ_FAILED),
		});
	}
	return tools;
}

export function agentTools(options: AgentToolsOptions): ToolSet {
	const { agent, emitCard, runTask, service, userId } = options;
	const tools = agentReadToolSet(agent, userId);
	for (const name of AGENT_WRITE_TOOL_NAMES) {
		const writeTool = agent.agentWriteTools[name];
		tools[name] = tool({
			description: writeTool.description,
			inputSchema: writeTool.inputSchema,
			execute: (input: unknown) =>
				guarded(
					name,
					async () => {
						const proposal = await service.proposeWrite(userId, name, input);
						if (proposal.card) {
							emitCard(proposal.card);
						}
						return proposal.output;
					},
					WRITE_FAILED
				),
		});
	}
	if (runTask) {
		tools[AGENT_TASK_TOOL_NAME] = tool({
			description:
				"Hand a self-contained piece of research to a subagent, for work that needs several lookups (for example: compare the options for a need across the directory, news and posts, or read a few pages and sum them up). The subagent has the read tools only, cannot change anything and cannot see this conversation, so give it full instructions. The member sees it as a task card with its steps. Returns the task's state and result. Run at most two tasks per answer.",
			inputSchema: agent.runTaskInput,
			execute: (input: RunTaskInput, { toolCallId }) =>
				guarded(
					AGENT_TASK_TOOL_NAME,
					() => runTask(input, toolCallId),
					TASK_FAILED
				),
		});
	}
	return tools;
}
