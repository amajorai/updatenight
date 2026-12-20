import { mock } from "bun:test";
import {
	AGENT_WRITE_TOOL_NAMES,
	type AgentWriteToolName,
	type AgentWriteToolOutput,
	type PendingActionData,
} from "@updatenight/types/agent";
import { z } from "zod";
import {
	chatIdSchema,
	mergeTurn,
	messagesToSave,
	modelWindow,
	type SavedMessage,
} from "../src/lib/agent/agent-conversation-turns.ts";
import type { ActionRecord } from "../src/lib/agent/index.ts";

// A stand-in for @updatenight/api/agent as the chat route reads it: the
// read and write tools with loose inputs, and a service whose answers each
// test sets. Register `module` with mock.module and call reset() before each
// test. A write tool call answers with `proposal` (an approve card by
// default); describeActions answers with `records`. Saved chats live in
// `conversations`, keyed by user id and chat id.

export function fakeAgentChat() {
	const state: {
		proposal: { card: PendingActionData | null; output: AgentWriteToolOutput };
		records: ActionRecord[];
	} = { proposal: pendingProposal(), records: [] };
	const conversations = new Map<string, SavedMessage[]>();
	const loadConversationMessages = mock(
		async (userId: string, chatId: string) =>
			structuredClone(conversations.get(`${userId}/${chatId}`) ?? [])
	);
	const saveConversation = mock(
		(userId: string, chatId: string, messages: SavedMessage[]) => {
			conversations.set(
				`${userId}/${chatId}`,
				structuredClone(messagesToSave(messages))
			);
			return Promise.resolve();
		}
	);
	const service = {
		describeActions: mock(async (_userId: string, _ids: string[]) =>
			state.records.slice()
		),
		proposeWrite: mock(
			async (_userId: string, _tool: AgentWriteToolName, _input: unknown) =>
				state.proposal
		),
	};
	const searchCatalog = mock(async (_input: { query: string }) => [
		{
			kind: "tool",
			name: "Vector Atlas",
			slug: "vector-atlas",
			tagline: "A vector database.",
		},
	]);
	const findSavedTools = mock(
		async (_userId: string, _input: { query?: string }) => []
	);
	const agentWriteTools = Object.fromEntries(
		AGENT_WRITE_TOOL_NAMES.map((name) => [
			name,
			{
				name,
				description: `The ${name} tool.`,
				inputSchema: z.looseObject({}),
			},
		])
	);
	const module = {
		agentService: () => service,
		agentWriteTools,
		chatIdSchema,
		findSavedTools,
		findSavedToolsInput: z.strictObject({ query: z.string().optional() }),
		searchCatalog,
		loadConversationMessages,
		mergeTurn,
		modelWindow,
		saveConversation,
		searchCatalogInput: z.strictObject({ query: z.string() }),
	};
	return {
		conversations,
		findSavedTools,
		module,
		searchCatalog,
		service,
		state,
		reset() {
			state.proposal = pendingProposal();
			state.records = [];
			service.describeActions.mockClear();
			service.proposeWrite.mockClear();
			searchCatalog.mockClear();
			findSavedTools.mockClear();
			conversations.clear();
			loadConversationMessages.mockClear();
			saveConversation.mockClear();
		},
	};
}

export const FAKE_ACTION_ID = "a".repeat(24);

function pendingProposal(): {
	card: PendingActionData;
	output: AgentWriteToolOutput;
} {
	const card: PendingActionData = {
		actionId: FAKE_ACTION_ID,
		kind: "create",
		title: 'Post "Shipping notes"',
		changes: [{ label: "Post", after: "Shipping notes" }],
		undo: true,
		expiresAt: "2026-12-10T12:00:00.000Z",
	};
	return {
		card,
		output: { status: "pending", actionId: card.actionId, title: card.title },
	};
}
