"use client";

import type { AgentChat } from "@updatenight/ui/components/agent-elements/agent-chat";
import { ToolRenderer } from "@updatenight/ui/components/agent-elements/tools/tool-renderer";
import type { ComponentProps } from "react";
import { PENDING_ACTION_TOOL, parsePendingAction } from "./agent-actions";
import { AgentStep } from "./agent-steps";
import { isStepPart, TASK_TOOL } from "./agent-steps-data";
import { ApproveCard } from "./approve-card";
import { PopupUserMessage } from "./page-context-bar";
import { TaskCard } from "./task-card";

/** Each starter sends a real prompt the agent can act on. */
export const STARTERS = [
	{
		label: "Post an update",
		prompt:
			"Help me post an update. Ask me what I want to share, then draft the post for me to approve.",
	},
	{ label: "Find tools I saved", prompt: "Find the tools I saved." },
	{
		label: "Catch me up on AI news",
		prompt:
			"Catch me up on the latest AI news here, in a few lines with links to the stories.",
	},
	{
		label: "Compare MCP servers",
		prompt:
			"Find a few popular MCP servers in the directory and compare them side by side.",
	},
] as const;

type Slots = NonNullable<ComponentProps<typeof AgentChat>["slots"]>;
type SlotToolProps = ComponentProps<NonNullable<Slots["ToolRenderer"]>>;

/**
 * Pending actions draw as approve cards, read steps as step rows and tasks
 * as task cards; any other tool as before.
 */
function PopupToolRenderer(props: SlotToolProps) {
	const { part } = props;
	if (part.type === PENDING_ACTION_TOOL) {
		const action = parsePendingAction(part.output);
		return action ? <ApproveCard action={action} /> : null;
	}
	if (part.type === TASK_TOOL) {
		return <TaskCard key={String(part.toolCallId)} part={part} />;
	}
	if (isStepPart(part.type)) {
		return <AgentStep chatStatus={props.chatStatus} part={part} />;
	}
	return <ToolRenderer {...(props as ComponentProps<typeof ToolRenderer>)} />;
}

/** The popup draws its field itself, under every view of the chat. */
const NoField = () => null;

export const SLOTS: Partial<Slots> = {
	InputBar: NoField,
	ToolRenderer: PopupToolRenderer,
	UserMessage: PopupUserMessage,
};
