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
import type { ActionRecord, PageContext } from "../src/lib/agent/index.ts";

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
		(
			userId: string,
			chatId: string,
			messages: SavedMessage[],
			{ create }: { create: boolean } = { create: true }
		) => {
			const key = `${userId}/${chatId}`;
			if (create || conversations.has(key)) {
				conversations.set(key, structuredClone(messagesToSave(messages)));
			}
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
	const loadPageContext = mock(
		(
			_reader: { id: string; role?: string | null },
			path: string
		): Promise<PageContext | null> =>
			Promise.resolve({ content: { name: "Page record" }, page: "entry", path })
	);
	const searchCatalog = mock(async (_input: { query: string }) => [
		{
			kind: "tool",
			name: "Vector Atlas",
			path: "/tools/vector-atlas",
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
	const loose = z.looseObject({});
	const emptyList = (key: string) => () => Promise.resolve({ [key]: [] });
	const agentReadTools = {
		searchCatalog: {
			description: "The searchCatalog tool.",
			inputSchema: z.strictObject({ query: z.string() }),
			run: async (_userId: string, input: { query: string }) => ({
				results: await searchCatalog(input),
			}),
		},
		findSavedTools: {
			description: "The findSavedTools tool.",
			inputSchema: z.strictObject({ query: z.string().optional() }),
			run: async (userId: string, input: { query?: string }) => ({
				saved: await findSavedTools(userId, input),
			}),
		},
		searchNews: {
			description: "The searchNews tool.",
			inputSchema: loose,
			run: emptyList("news"),
		},
		searchPosts: {
			description: "The searchPosts tool.",
			inputSchema: loose,
			run: emptyList("posts"),
		},
		openEntry: {
			description: "The openEntry tool.",
			inputSchema: loose,
			run: () => Promise.resolve({ error: "No entry." }),
		},
		compareTools: {
			description: "The compareTools tool.",
			inputSchema: loose,
			run: () => Promise.resolve({ entries: [], missing: [] }),
		},
		readLink: {
			description: "The readLink tool.",
			inputSchema: loose,
			run: () => Promise.resolve({ error: "Not read." }),
		},
		searchWeb: {
			description: "The searchWeb tool.",
			inputSchema: loose,
			run: emptyList("results"),
		},
	};
	const tasks = new Map<string, { state: string; title: string }>();
	const startTask = mock(
		(userId: string, task: { taskId: string; title: string }) => {
			const key = `${userId}/${task.taskId}`;
			if (tasks.has(key)) {
				return Promise.resolve(false);
			}
			tasks.set(key, { state: "running", title: task.title });
			return Promise.resolve(true);
		}
	);
	const finishTask = mock(
		(userId: string, taskId: string, outcome: Record<string, unknown>) => {
			const task = tasks.get(`${userId}/${taskId}`);
			if (task) {
				task.state = "error" in outcome ? "failed" : "done";
			}
			return Promise.resolve();
		}
	);
	const module = {
		addTaskStep: mock(() => Promise.resolve()),
		agentReadTools,
		agentService: () => service,
		agentWriteTools,
		describeTasks: mock(async (_userId: string, _ids: string[]) => []),
		finishTask,
		runTaskInput: z.strictObject({
			title: z.string(),
			instructions: z.string(),
		}),
		startTask,
		chatIdSchema,
		findSavedTools,
		findSavedToolsInput: z.strictObject({ query: z.string().optional() }),
		searchCatalog,
		loadConversationMessages,
		loadPageContext,
		mergeTurn,
		modelWindow,
		saveConversation,
		searchCatalogInput: z.strictObject({ query: z.string() }),
	};
	return {
		conversations,
		findSavedTools,
		loadPageContext,
		module,
		searchCatalog,
		service,
		state,
		tasks,
		reset() {
			state.proposal = pendingProposal();
			state.records = [];
			tasks.clear();
			startTask.mockClear();
			finishTask.mockClear();
			service.describeActions.mockClear();
			service.proposeWrite.mockClear();
			searchCatalog.mockClear();
			findSavedTools.mockClear();
			conversations.clear();
			loadConversationMessages.mockClear();
			loadPageContext.mockClear();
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
