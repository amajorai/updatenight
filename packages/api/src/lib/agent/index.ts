import { admitAgentWrite, PublicWriteLimitError } from "../public-writes.ts";
import { type AgentService, createAgentService } from "./agent-service.ts";
import { mongoAgentStore } from "./agent-store.ts";
import { agentWriteTools } from "./agent-tool-registry.ts";

/**
 * The agent as the API routes and the chat route use it: the service on
 * MongoDB with the write tools and the agent write budget. Exported as
 * `@updatenight/api/agent`.
 */

export {
	AgentConflictError,
	AgentCursorError,
	AgentNotFoundError,
	actionResultDataSchema,
	agentChangesSchema,
	MAX_SUMMARY,
	MAX_TITLE,
	objectIdSchema,
	pendingActionDataSchema,
} from "./agent-contract.ts";
export {
	chatIdSchema,
	conversationTitleSchema,
	mergeTurn,
	messagesToSave,
	modelWindow,
	type SavedMessage,
} from "./agent-conversation-turns.ts";
export {
	type Conversation,
	ConversationCursorError,
	type ConversationPage,
	type ConversationSummary,
	deleteConversation,
	getConversation,
	listConversations,
	loadConversationMessages,
	renameConversation,
	saveConversation,
} from "./agent-conversations.ts";
export {
	loadPageContext,
	type PageContext,
} from "./agent-page-context.ts";
export { type AgentReadTool, agentReadTools } from "./agent-read-registry.ts";
export {
	findSavedTools,
	findSavedToolsInput,
	searchCatalog,
	searchCatalogInput,
} from "./agent-read-tools.ts";
export type { ActionRecord, AgentService, Proposal } from "./agent-service.ts";
export {
	addTaskStep,
	describeTasks,
	finishTask,
	getTask,
	runTaskInput,
	startTask,
	type TaskRecord,
} from "./agent-tasks.ts";
export { agentWriteTools } from "./agent-tool-registry.ts";

async function admit(userId: string): Promise<boolean> {
	try {
		await admitAgentWrite(userId);
		return true;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return false;
		}
		throw error;
	}
}

let service: AgentService | null = null;

/** The one agent service of the process. */
export function agentService(): AgentService {
	service ??= createAgentService({
		admit,
		store: mongoAgentStore(),
		tools: agentWriteTools,
	});
	return service;
}
