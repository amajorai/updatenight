import type { AgentService } from "@updatenight/api/agent";
import {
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
 */

type AgentModule = typeof import("@updatenight/api/agent");

export interface AgentToolsOptions {
	agent: AgentModule;
	/** Sends an approve card to the page. */
	emitCard(card: PendingActionData): void;
	service: AgentService;
	userId: string;
}

const READ_FAILED = { error: "I could not read that right now." };
const WRITE_FAILED: AgentWriteToolOutput = {
	status: "refused",
	message:
		"Something went wrong with this change. Check the Activity tab before asking again.",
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

export function agentTools(options: AgentToolsOptions): ToolSet {
	const { agent, emitCard, service, userId } = options;
	const tools: ToolSet = {
		searchCatalog: tool({
			description:
				"Search the published Update Night catalog of AI developer tools, skills, MCP servers and components. Returns up to 8 entries with their kind and slug.",
			inputSchema: agent.searchCatalogInput,
			execute: (input) =>
				guarded(
					"searchCatalog",
					async () => ({ results: await agent.searchCatalog(input) }),
					READ_FAILED
				),
		}),
		findSavedTools: tool({
			description:
				"List the signed-in member's own saved tools, newest first, optionally filtered by words in the name or tagline.",
			inputSchema: agent.findSavedToolsInput,
			execute: (input) =>
				guarded(
					"findSavedTools",
					async () => ({ saved: await agent.findSavedTools(userId, input) }),
					READ_FAILED
				),
		}),
	};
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
	return tools;
}
