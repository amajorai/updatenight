import { mock } from "bun:test";
import type {
	AgentActionKind,
	AgentWriteToolName,
} from "@updatenight/types/agent";
import { z } from "zod";
import {
	type AgentToolRefusal,
	type AgentWriteTools,
	writeTool,
} from "../src/lib/agent/agent-tools.ts";

// Write tools for agent service and route tests. Each takes {text}, names
// its card "<tool> <text>", and records apply and undo calls in `applied` and
// `undone`. Set a refusal in `state` to make prepare, apply or undo refuse.
// The kinds and undo support match the real tools: deletePost cannot be
// undone. Only saveTool may skip the card (NO_ASK_WRITE_TOOLS).

export function fakeAgentTools() {
	const state: {
		applyRefusal: AgentToolRefusal | null;
		prepareRefusal: AgentToolRefusal | null;
		undoRefusal: AgentToolRefusal | null;
	} = { applyRefusal: null, prepareRefusal: null, undoRefusal: null };
	const applied = mock((_userId: string, _args: { text: string }) =>
		Promise.resolve()
	);
	const undone = mock((_userId: string, _payload: { text: string }) =>
		Promise.resolve()
	);
	const text = z.strictObject({ text: z.string().max(50) });

	function fakeTool(
		name: AgentWriteToolName,
		kind: AgentActionKind,
		canUndo: boolean
	) {
		return writeTool({
			name,
			kind,
			description: name,
			inputSchema: text,
			argsSchema: text,
			undoSchema: text,
			prepare(_userId, input) {
				if (state.prepareRefusal) {
					return Promise.reject(state.prepareRefusal);
				}
				return Promise.resolve({
					args: { text: input.text },
					changes: [{ label: "Text", after: input.text }],
					title: `${name} ${input.text}`,
					undo: canUndo,
				});
			},
			async apply(userId, args) {
				if (state.applyRefusal) {
					throw state.applyRefusal;
				}
				await applied(userId, args);
				return {
					entity: { id: "entity-1", kind: "post" },
					sentence: `Did ${name} ${args.text}`,
					summary: `${name} done`,
					undo: canUndo ? { text: args.text } : null,
				};
			},
			async undo(userId, payload) {
				if (state.undoRefusal) {
					throw state.undoRefusal;
				}
				await undone(userId, payload);
				return `Undid ${payload.text}`;
			},
		});
	}

	const tools: AgentWriteTools = {
		postUpdate: fakeTool("postUpdate", "create", true),
		editPost: fakeTool("editPost", "update", true),
		deletePost: fakeTool("deletePost", "delete", false),
		saveTool: fakeTool("saveTool", "create", true),
		unsaveTool: fakeTool("unsaveTool", "delete", true),
		requestTool: fakeTool("requestTool", "create", false),
		changeDisplayName: fakeTool("changeDisplayName", "account", true),
	};
	return {
		applied,
		state,
		tools,
		undone,
		reset() {
			state.applyRefusal = null;
			state.prepareRefusal = null;
			state.undoRefusal = null;
			applied.mockClear();
			undone.mockClear();
		},
	};
}
